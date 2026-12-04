"""Startup recovery for Summons interrupted by a server restart (Req 10.5)."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from ..models import Event, Summon

# Statuses where a background pipeline task was running. `autopsy_complete`
# waits on the user, so it is not in flight and is left alone.
IN_FLIGHT_STATUSES = ("summoned", "autopsy", "resurrecting", "verifying")
INTERRUPTED_REASON = "interrupted"


def mark_interrupted_summons(session_factory: sessionmaker[Session]) -> int:
    """Mark in-flight Summons ``failed`` with reason ``interrupted``.

    Returns the number of Summons updated. Retry stays possible because the
    source files and earlier artifacts are untouched.
    """
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    with session_factory() as session:
        summons = session.scalars(
            select(Summon).where(Summon.status.in_(IN_FLIGHT_STATUSES))
        ).all()
        for s in summons:
            stage = s.status
            s.status = "failed"
            s.failure_reason = INTERRUPTED_REASON
            s.updated_at = now
            session.add(
                Event(
                    summon_id=s.id,
                    stage=stage,
                    level="error",
                    message="Server restarted mid-pipeline; run interrupted. You can retry.",
                    created_at=now,
                )
            )
        session.commit()
        return len(summons)
