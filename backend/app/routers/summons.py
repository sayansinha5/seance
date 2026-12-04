"""Summon endpoints (Req 1.1, 1.2, 1.7, 6.1, 6.3).

Creates Summon records, stores source files and starts the pipeline stages as
background tasks. Every summons route requires a signed-in user (Req 14) and is
scoped to that user: other users' summons answer 404.
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import re
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Iterator

from fastapi import APIRouter, Depends, Request, Response
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..config import Settings, get_limits, get_settings
from ..llm.base import LLMClient
from ..llm.factory import get_client
from ..models import Report, SourceFile, Summon, User
from ..pipeline.autopsy import STARTABLE_STATUSES, run_autopsy
from ..pipeline.orchestrator import RESURRECTABLE_STATUSES, is_resurrectable, run_resurrect
from ..pipeline.resurrect import validate_output_path
from ..pipeline.spec_models import BehaviorSpec
from ..pipeline.verify import is_verifiable, run_verify
from ..schemas import (
    ApiError,
    DemoCorpseOut,
    FileOut,
    GeneratedFileOut,
    SpecOut,
    SummonCreate,
    SummonDetail,
    SummonOut,
    VerificationResultOut,
)
from ..utils import archive, detect, github
from ..utils import auth as auth_utils
from ..utils.ratelimit import SlidingWindowLimiter

logger = logging.getLogger("seance")
router = APIRouter(prefix="/api", tags=["summons"])

DEMO_CORPSES_DIR = Path(__file__).resolve().parents[3] / "demo-corpses"
DEMO_META_FILE = "corpse.json"
_DEMO_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
_UUID_RE = re.compile(r"^[0-9a-fA-F-]{36}$")

# run_autopsy / run_resurrect / run_verify: (summon_id, *, llm, session_factory)
StageRunner = Callable[..., Awaitable[Any]]

_STATUS_FOR_CODE = {
    "invalid_github_url": 400,
    "repo_not_found": 404,
    "github_rate_limited": 502,
    "fetch_failed": 502,
    "fetch_timeout": 504,
    "archive_too_large": 413,
    "archive_too_many_files": 422,
    "invalid_archive": 400,
    "unsafe_archive": 400,
    "unsupported_type": 422,
    "ambiguous_type": 422,
}


# ---------------------------------------------------------------- helpers
def get_db(request: Request) -> Iterator[Session]:
    with request.app.state.session_factory() as session:
        yield session


def user_from_cookie(request: Request, db: Session, settings: Settings) -> User | None:
    """The user named by a valid ``seance_auth`` cookie, else None."""
    token = request.cookies.get(auth_utils.COOKIE_NAME)
    user_id = (
        auth_utils.decode_token(token, settings.AUTH_SECRET.get_secret_value()) if token else None
    )
    return db.get(User, user_id) if user_id is not None else None


def current_user(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    """The signed-in user from the ``seance_auth`` cookie, else 401 (Req 14.1)."""
    user = user_from_cookie(request, db, settings)
    if user is None:
        raise ApiError(
            401, "unauthenticated", "Sign in to continue.", headers={"Cache-Control": "no-store"}
        )
    return user


def enforce_summon_rate_limit(request: Request, user: User = Depends(current_user)) -> User:
    """Req 10.3: at most 5 summons per hour per user; runs before any work."""
    limiter = getattr(request.app.state, "rate_limiter", None)
    if limiter is None:
        limiter = request.app.state.rate_limiter = SlidingWindowLimiter()
    retry_after = limiter.acquire(f"user:{user.id}")
    if retry_after is not None:
        raise ApiError(
            429,
            "rate_limited",
            "Summon limit reached (5 per hour). Try again later.",
            headers={"Retry-After": str(retry_after)},
        )
    return user


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _to_api_error(exc: Exception) -> ApiError:
    code = getattr(exc, "code", "bad_request")
    return ApiError(_STATUS_FOR_CODE.get(code, 400), code, getattr(exc, "message", str(exc)))


def _source_limit_error(max_source: int) -> ApiError:
    return ApiError(
        413,
        "archive_too_large",
        f"Project exceeds the {max_source // (1024 * 1024)} MB source limit.",
    )


def _check_limits(files: dict[str, bytes]) -> None:
    max_source = get_limits().max_source_bytes
    if len(files) > archive.MAX_FILES:
        raise ApiError(
            422, "archive_too_many_files", f"Project exceeds the {archive.MAX_FILES} file limit."
        )
    if sum(len(c) for c in files.values()) > max_source:
        raise _source_limit_error(max_source)


def _create_summon(
    db: Session,
    user_id: int,
    name: str,
    kind: str,
    ref: str | None,
    files: dict[str, bytes],
) -> Summon:
    try:
        legacy_type = detect.detect_type(files)
    except detect.DetectError as exc:
        raise _to_api_error(exc) from None
    now = _now()
    summon = Summon(
        id=str(uuid.uuid4()),
        user_id=user_id,
        session_id=f"user-{user_id}",  # legacy NOT NULL column; unused for authorization
        name=(name or "untitled")[:255],
        source_kind=kind,
        source_ref=ref[:1024] if ref else None,
        legacy_type=legacy_type,
        status="summoned",
        created_at=now,
        updated_at=now,
    )
    for path, data in files.items():
        if b"\x00" in data:  # binary file; not stored as text
            continue
        summon.source_files.append(
            SourceFile(path=path, content=data.decode("utf-8", errors="replace"))
        )
    db.add(summon)
    db.commit()
    return summon


def _from_github(db: Session, uid: int, url: str) -> Summon:
    try:
        ref = github.parse_github_url(url)
        lim = get_limits()
        files = archive.safe_extract(
            github.fetch_repo(url, max_bytes=lim.max_upload_bytes),
            max_archive_bytes=lim.max_upload_bytes,
            max_total_bytes=lim.max_source_bytes,
        )
    except (github.GitHubError, archive.ArchiveError) as exc:
        raise _to_api_error(exc) from None
    _check_limits(files)
    return _create_summon(db, uid, ref.repo, "github", ref.canonical_url, files)


def _from_upload(db: Session, uid: int, filename: str, data: bytes) -> Summon:
    try:
        lim = get_limits()
        files = archive.safe_extract(
            data,
            max_archive_bytes=lim.max_upload_bytes,
            max_total_bytes=lim.max_source_bytes,
        )
    except archive.ArchiveError as exc:
        raise _to_api_error(exc) from None
    _check_limits(files)
    stem = Path(filename.replace("\\", "/")).stem if filename else ""
    return _create_summon(db, uid, stem or "upload", "upload", filename[:1024] or None, files)


def _demo_root(demo_id: str) -> Path:
    if not _DEMO_ID_RE.match(demo_id or ""):
        raise ApiError(404, "demo_not_found", "Unknown demo corpse.")
    root = DEMO_CORPSES_DIR / demo_id
    if not root.is_dir() or root.is_symlink():
        raise ApiError(404, "demo_not_found", "Unknown demo corpse.")
    return root


def _read_meta(root: Path) -> dict:
    try:
        meta = json.loads((root / DEMO_META_FILE).read_text(encoding="utf-8"))
        return meta if isinstance(meta, dict) else {}
    except (OSError, ValueError):
        return {}


def _load_demo_files(root: Path) -> dict[str, bytes]:
    files: dict[str, bytes] = {}
    total = 0
    max_source = get_limits().max_source_bytes
    for p in sorted(root.rglob("*")):
        rel = p.relative_to(root).as_posix()
        if p.is_symlink() or not p.is_file() or rel == DEMO_META_FILE:
            continue
        if any(part.startswith(".") for part in rel.split("/")):
            continue
        total += p.stat().st_size
        if len(files) >= archive.MAX_FILES:
            raise ApiError(
                422, "archive_too_many_files", f"Project exceeds the {archive.MAX_FILES} file limit."
            )
        if total > max_source:
            raise _source_limit_error(max_source)
        files[rel] = p.read_bytes()
    return files


def _from_demo(db: Session, uid: int, demo_id: str) -> Summon:
    root = _demo_root(demo_id)
    meta = _read_meta(root)
    files = _load_demo_files(root)
    _check_limits(files)
    return _create_summon(db, uid, str(meta.get("name") or demo_id), "demo", demo_id, files)


def _out(summon: Summon, cls=SummonOut):
    out = cls.model_validate(summon)
    out.report_slug = summon.report.slug if summon.report else None
    return out


def _owned(db: Session, user: User, summon_id: str) -> Summon:
    if not _UUID_RE.match(summon_id):
        raise ApiError(404, "not_found", "Summon not found.")
    summon = db.scalars(
        select(Summon)
        .where(Summon.id == summon_id, Summon.user_id == user.id)
        .options(selectinload(Summon.report))
    ).first()
    if summon is None:
        raise ApiError(404, "not_found", "Summon not found.")
    return summon


# -------------------------------------------------------------- endpoints
@router.post("/summons", response_model=SummonOut, status_code=201)
async def create_summon(
    request: Request,
    user: User = Depends(enforce_summon_rate_limit),
    db: Session = Depends(get_db),
):
    ctype = request.headers.get("content-type", "").lower()
    if ctype.startswith("multipart/form-data"):
        form = await request.form()
        upload = form.get("file")
        if set(form.keys()) - {"file"} or upload is None or not hasattr(upload, "read"):
            raise ApiError(400, "invalid_request", "Provide a single .zip in the 'file' field.")
        max_upload = get_limits().max_upload_bytes
        data = await upload.read(max_upload + 1)
        if len(data) > max_upload:
            raise ApiError(
                413,
                "archive_too_large",
                f"Archive exceeds the {max_upload // (1024 * 1024)} MB limit.",
            )
        summon = await run_in_threadpool(_from_upload, db, user.id, upload.filename or "", data)
        return _out(summon)

    try:
        body = SummonCreate.model_validate(await request.json())
    except Exception:
        raise ApiError(
            400, "invalid_request", "Provide exactly one of github_url, demo_id, or a zip file."
        ) from None
    if (body.github_url is None) == (body.demo_id is None):
        raise ApiError(
            400, "invalid_request", "Provide exactly one of github_url, demo_id, or a zip file."
        )
    if body.github_url is not None:
        summon = await run_in_threadpool(_from_github, db, user.id, body.github_url)
    else:
        summon = await run_in_threadpool(_from_demo, db, user.id, body.demo_id)
    return _out(summon)


@router.get("/summons", response_model=list[SummonOut])
def list_summons(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Summon)
        .where(Summon.user_id == user.id)
        .options(selectinload(Summon.report))
        .order_by(Summon.created_at.desc(), Summon.id)
    ).all()
    return [_out(s) for s in rows]


@router.get("/summons/{summon_id}", response_model=SummonDetail)
def get_summon(summon_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    summon = _owned(db, user, summon_id)
    out = _out(summon, SummonDetail)
    if summon.behavior_spec is not None:
        out.spec = SpecOut(
            spec=summon.behavior_spec.spec_json, approved=summon.behavior_spec.approved
        )
    out.source_files = [FileOut.model_validate(f) for f in summon.source_files]
    out.generated_files = [GeneratedFileOut.model_validate(f) for f in summon.generated_files]
    out.verification_results = [
        VerificationResultOut.model_validate(r) for r in summon.verification_results
    ]
    return out


@router.delete("/summons/{summon_id}", status_code=204)
def delete_summon(summon_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    summon = _owned(db, user, summon_id)
    db.delete(summon)  # related rows are removed by ON DELETE CASCADE
    db.commit()
    return Response(status_code=204)


# ------------------------------------------------------- pipeline tasks
def _background_tasks(request: Request) -> dict:
    tasks = getattr(request.app.state, "pipeline_tasks", None)
    if tasks is None:
        tasks = request.app.state.pipeline_tasks = {}
    return tasks


async def _run_stage(
    stage: str, run: StageRunner, tasks: dict, summon_id: str, llm: LLMClient, session_factory
) -> None:
    try:
        await run(summon_id, llm=llm, session_factory=session_factory)
    except asyncio.CancelledError:
        raise
    except Exception as exc:  # the stage already records failures; last resort
        logger.error("%s task crashed for %s: %s", stage, summon_id, type(exc).__name__)
    finally:
        tasks.pop(summon_id, None)


def _start_stage(
    request: Request, tasks: dict, summon_id: str, stage: str, run: StageRunner, llm: LLMClient
) -> None:
    task = asyncio.create_task(
        _run_stage(stage, run, tasks, summon_id, llm, request.app.state.session_factory)
    )
    tasks[summon_id] = task  # strong reference + guard: one pipeline task per summon


# ------------------------------------------------- autopsy / spec / approve
@router.post("/summons/{summon_id}/autopsy", status_code=202)
async def start_autopsy(
    summon_id: str,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    llm: LLMClient = Depends(get_client),
):
    summon = _owned(db, user, summon_id)
    tasks = _background_tasks(request)
    if summon_id in tasks or summon.status not in STARTABLE_STATUSES:
        raise ApiError(
            409,
            "invalid_state",
            f"Autopsy cannot start while the summon is '{summon.status}'.",
        )
    _start_stage(request, tasks, summon_id, "autopsy", run_autopsy, llm)
    return {"id": summon_id, "status": "autopsy"}


@router.put("/summons/{summon_id}/spec", response_model=SpecOut)
async def update_spec(
    summon_id: str,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    summon = _owned(db, user, summon_id)
    if summon.status != "autopsy_complete" or summon.behavior_spec is None:
        raise ApiError(
            409,
            "invalid_state",
            f"The spec can only be edited when the autopsy is complete (status: '{summon.status}').",
        )
    try:
        body = await request.json()
        if isinstance(body, dict) and set(body) == {"spec"}:
            body = body["spec"]
        spec = BehaviorSpec.model_validate(body)
    except Exception:
        # Details omitted: validation errors may echo user-supplied values.
        raise ApiError(
            422, "invalid_spec", "The Behavior Spec does not match the required schema."
        ) from None
    row = summon.behavior_spec
    row.spec_json = spec.model_dump(mode="json")
    row.approved = False
    summon.updated_at = _now()
    db.commit()
    return SpecOut(spec=row.spec_json, approved=False)


@router.post("/summons/{summon_id}/approve", response_model=SpecOut)
def approve_spec(
    summon_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    summon = _owned(db, user, summon_id)
    row = summon.behavior_spec
    if summon.status != "autopsy_complete" or row is None:
        raise ApiError(
            409,
            "invalid_state",
            f"The spec can only be approved when the autopsy is complete (status: '{summon.status}').",
        )
    try:
        spec = BehaviorSpec.model_validate(row.spec_json)
    except Exception:
        raise ApiError(
            409, "invalid_spec", "The stored Behavior Spec is invalid and cannot be approved."
        ) from None
    row.approved = True
    summon.updated_at = _now()
    db.commit()
    return SpecOut(spec=spec.model_dump(mode="json"), approved=True)


# ------------------------------------------- resurrect / verify / download
@router.post("/summons/{summon_id}/resurrect", status_code=202)
async def start_resurrect(
    summon_id: str,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    llm: LLMClient = Depends(get_client),
):
    summon = _owned(db, user, summon_id)
    tasks = _background_tasks(request)
    if summon_id in tasks or not is_resurrectable(summon):
        if summon.status in RESURRECTABLE_STATUSES and summon_id not in tasks:
            msg = "The Behavior Spec must be approved before resurrection."
        else:
            msg = f"Resurrection cannot start while the summon is '{summon.status}'."
        raise ApiError(409, "invalid_state", msg)
    _start_stage(request, tasks, summon_id, "resurrect", run_resurrect, llm)
    return {"id": summon_id, "status": "resurrecting"}


@router.post("/summons/{summon_id}/verify", status_code=202)
async def start_verify(
    summon_id: str,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    llm: LLMClient = Depends(get_client),
):
    summon = _owned(db, user, summon_id)
    tasks = _background_tasks(request)
    if summon_id in tasks or not is_verifiable(summon):
        raise ApiError(
            409,
            "invalid_state",
            f"Verification cannot start while the summon is '{summon.status}'.",
        )
    _start_stage(request, tasks, summon_id, "verify", run_verify, llm)
    return {"id": summon_id, "status": "verifying"}


def _build_zip(files: list[tuple[str, str]]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path, content in files:
            info = zipfile.ZipInfo(path, date_time=(2020, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, content.encode("utf-8"))
    return buf.getvalue()


@router.get("/summons/{summon_id}/download")
def download_files(
    summon_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    summon = _owned(db, user, summon_id)
    files: list[tuple[str, str]] = []
    for f in sorted(summon.generated_files, key=lambda f: f.path):
        try:
            files.append((validate_output_path(f.path), f.content))
        except ValueError:
            logger.warning("download: skipped unsafe stored path for %s", summon_id)
    if not files:
        raise ApiError(404, "no_generated_files", "There are no generated files to download.")
    data = _build_zip(files)
    return Response(
        content=data,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{summon_id}.zip"'},
    )


@router.get("/demo-corpses", response_model=list[DemoCorpseOut])
def list_demo_corpses(_user: User = Depends(current_user)):
    if not DEMO_CORPSES_DIR.is_dir():
        return []
    out: list[DemoCorpseOut] = []
    for root in sorted(DEMO_CORPSES_DIR.iterdir()):
        if root.is_symlink() or not root.is_dir() or not _DEMO_ID_RE.match(root.name):
            continue
        meta = _read_meta(root)
        legacy = meta.get("legacy_type")
        out.append(
            DemoCorpseOut(
                id=root.name,
                name=str(meta.get("name") or root.name),
                description=str(meta.get("description") or ""),
                legacy_type=legacy if legacy in ("python2", "jquery") else None,
            )
        )
    return out
