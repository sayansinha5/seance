"""``GET /api/summons/{id}/events``: SSE progress stream (Req 7.1, 7.3)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from ..utils.events import event_stream
from ..models import User
from .summons import _owned, current_user, get_db

router = APIRouter(prefix="/api", tags=["events"])


def _last_event_id(request: Request) -> int:
    raw = request.headers.get("last-event-id", "").strip()
    return int(raw) if raw.isdigit() else 0


@router.get("/summons/{summon_id}/events")
async def stream_events(
    summon_id: str,
    request: Request,
    after: int | None = Query(default=None, ge=0),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    # Ownership check happens before streaming starts: 404 for other users.
    _owned(db, user, summon_id)
    cursor = after if after is not None else _last_event_id(request)
    return StreamingResponse(
        event_stream(request.app.state.session_factory, summon_id, cursor),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",  # nginx: don't buffer the stream
        },
    )
