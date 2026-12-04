"""``GET /api/tombstone/{slug}``: public report (Req 5.2, 5.3).

No authentication is required (public page). The stored report is already free of session
ids, source references and file contents (see ``pipeline/report.py``); only an
allow-listed set of top-level keys is returned as defense in depth.
"""

from __future__ import annotations

import re
from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Report
from ..schemas import ApiError
from .summons import get_db

router = APIRouter(prefix="/api", tags=["reports"])

# secrets.token_urlsafe(8) gives 11 chars; the column allows up to 16.
SLUG_RE = re.compile(r"[A-Za-z0-9_-]{8,16}")
PUBLIC_KEYS = ("slug", "generated_at", "tombstone", "birth_certificate")
SAFE_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "public, max-age=60",
    "Referrer-Policy": "no-referrer",
}


def _not_found() -> ApiError:
    return ApiError(404, "not_found", "Tombstone not found.")


@router.get("/tombstone/{slug}")
def get_tombstone(
    slug: str,
    format: Literal["json", "md"] = Query(default="json"),
    db: Session = Depends(get_db),
):
    # Reject malformed slugs before touching the database.
    if not SLUG_RE.fullmatch(slug):
        raise _not_found()
    report = db.scalar(select(Report).where(Report.slug == slug))
    if report is None:
        raise _not_found()

    if format == "md":
        return Response(
            content=report.markdown,
            media_type="text/markdown; charset=utf-8",
            headers={
                **SAFE_HEADERS,
                "Content-Disposition": f'attachment; filename="tombstone-{report.slug}.md"',
            },
        )

    data = report.data_json if isinstance(report.data_json, dict) else {}
    body = {k: data[k] for k in PUBLIC_KEYS if k in data}
    body["slug"] = report.slug
    body["markdown"] = report.markdown
    return JSONResponse(content=body, headers=SAFE_HEADERS)
