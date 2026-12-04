"""Resurrect stage orchestration (Req 3.1, 3.5, 3.6).

State machine: ``autopsy_complete`` (spec approved) ``-> resurrecting ->
resurrected``, or ``failed`` keeping partial output. A retry from ``failed``
replaces earlier generated files. Verification (``pipeline.verify``) then runs
from ``resurrected``.

Events, ``failure_reason`` and logs never contain the API key, raw model
output, or source text.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from ..llm.base import LLMClient
from ..models import BehaviorSpecRow, GeneratedFile, SourceFile, Summon
from ..utils.events import emit
from .resurrect import ResurrectError, generate_files
from .spec_models import BehaviorSpec
from .syntax_gate import GateFailure, gate_and_repair

logger = logging.getLogger("seance")

STAGE = "resurrect"
RESURRECTABLE_STATUSES = ("autopsy_complete", "failed")  # failed = retry


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def is_resurrectable(summon: Summon) -> bool:
    """Status allows a start and an approved spec exists."""
    row = summon.behavior_spec
    return summon.status in RESURRECTABLE_STATUSES and row is not None and bool(row.approved)


def _begin(session_factory: sessionmaker[Session], summon_id: str):
    """Atomically move to ``resurrecting``; return (legacy_type, spec, files) or None."""
    with session_factory() as session:
        s = session.get(Summon, summon_id)
        if s is None or not is_resurrectable(s):
            return None
        rows = session.scalars(
            select(SourceFile).where(SourceFile.summon_id == summon_id)
        ).all()
        spec = BehaviorSpec.model_validate(s.behavior_spec.spec_json)
        s.status = "resurrecting"
        s.failure_reason = None
        s.updated_at = _now()
        session.commit()
        return s.legacy_type, spec, {r.path: r.content for r in rows}


def _persist_files(
    session_factory: sessionmaker[Session],
    summon_id: str,
    files: dict[str, str],
    status: str,
    failure_reason: str | None = None,
) -> None:
    """Replace generated files and set status in one transaction."""
    with session_factory() as session:
        old = session.scalars(
            select(GeneratedFile).where(GeneratedFile.summon_id == summon_id)
        ).all()
        revision = max((f.revision for f in old), default=0) + 1
        for f in old:
            session.delete(f)
        session.flush()
        for path in sorted(files):
            session.add(
                GeneratedFile(
                    summon_id=summon_id, path=path, content=files[path], revision=revision
                )
            )
        s = session.get(Summon, summon_id)
        if s is not None:
            s.status = status
            s.failure_reason = failure_reason
            s.updated_at = _now()
        session.commit()


def _set_failed(
    session_factory: sessionmaker[Session], summon_id: str, reason: str
) -> None:
    with session_factory() as session:
        s = session.get(Summon, summon_id)
        if s is None:
            return
        s.status = "failed"
        s.failure_reason = reason
        s.updated_at = _now()
        session.commit()


async def run_resurrect(
    summon_id: str,
    *,
    llm: LLMClient,
    session_factory: sessionmaker[Session],
) -> dict[str, str] | None:
    """Run generation + syntax gate; returns the persisted files, or None on failure.

    Never raises for pipeline failures: they set ``failed`` + ``failure_reason``
    and emit an error event. Partial output from a gate failure is persisted.
    """
    begun = await asyncio.to_thread(_begin, session_factory, summon_id)
    if begun is None:
        logger.warning("resurrect: summon %s missing or not startable", summon_id)
        return None
    legacy_type, spec, sources = begun

    try:
        await emit(session_factory, summon_id, STAGE, "info",
                   "The Necromancer begins the rite of resurrection...", 5)
        generated = await generate_files(legacy_type, spec, sources, llm=llm)
        await emit(session_factory, summon_id, STAGE, "info",
                   f"Generated {len(generated)} file(s). Checking syntax...", 60)

        outcome = await gate_and_repair(generated, llm=llm)
        if outcome.attempts:
            await emit(session_factory, summon_id, STAGE, "warn",
                       f"Syntax errors repaired after {outcome.attempts} attempt(s).", 85)
        if outcome.unchecked:
            await emit(session_factory, summon_id, STAGE, "warn",
                       f"{len(outcome.unchecked)} JavaScript file(s) could not be "
                       "syntax-checked (sandbox unavailable).", 90)

        await asyncio.to_thread(
            _persist_files, session_factory, summon_id, outcome.files, "resurrected"
        )
        await emit(session_factory, summon_id, STAGE, "info",
                   f"Resurrection complete: {len(outcome.files)} file(s) stored.", 100)
        return outcome.files
    except asyncio.CancelledError:
        raise
    except Exception as exc:  # noqa: BLE001 - convert every failure to `failed`
        if isinstance(exc, ResurrectError):
            reason = str(exc)
        else:
            reason = f"Resurrection failed unexpectedly ({type(exc).__name__})."
        logger.error("resurrect failed for %s: %s", summon_id, type(exc).__name__)
        try:
            if isinstance(exc, GateFailure) and exc.files:
                await asyncio.to_thread(
                    _persist_files, session_factory, summon_id, exc.files, "failed", reason
                )
            else:
                await asyncio.to_thread(_set_failed, session_factory, summon_id, reason)
            await emit(session_factory, summon_id, STAGE, "error", reason)
        except Exception:  # noqa: BLE001
            logger.error("resurrect: could not record failure for %s", summon_id)
        return None
