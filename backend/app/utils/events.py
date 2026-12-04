"""Event emitter and SSE helpers (Req 7.1, 7.3).

``emit`` persists an event to the ``events`` table first, then fans it out to
live subscribers of the same Summon. Subscribers are in-process asyncio queues,
so pipeline tasks and the SSE endpoint must share one event loop (they do: both
run inside the FastAPI app). The persisted row id is the SSE ``id`` and the
replay cursor, so a reconnecting client resumes with ``?after=<id>``.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from ..models import LEVELS, Event

logger = logging.getLogger("seance")

MAX_MESSAGE_CHARS = 4000
REPLAY_BATCH = 500


@dataclass(frozen=True)
class EventRecord:
    id: int
    stage: str
    level: str
    message: str
    progress: int | None
    ts: str

    def payload(self) -> dict[str, Any]:
        """Wire schema: ``{stage, level, message, progress, ts}``."""
        return {
            "stage": self.stage,
            "level": self.level,
            "message": self.message,
            "progress": self.progress,
            "ts": self.ts,
        }


def _iso(dt: datetime) -> str:
    if dt.tzinfo is None:  # stored as naive UTC
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _record(row: Event) -> EventRecord:
    return EventRecord(
        id=row.id,
        stage=row.stage,
        level=row.level,
        message=row.message,
        progress=row.progress,
        ts=_iso(row.created_at),
    )


def format_sse(rec: EventRecord) -> str:
    data = json.dumps(rec.payload(), ensure_ascii=False, separators=(",", ":"))
    return f"id: {rec.id}\ndata: {data}\n\n"


KEEPALIVE = ": keep-alive\n\n"


def _redact(message: str) -> str:
    """Never let the LLM API key reach the events table or the stream (Req 8.4)."""
    try:
        from ..config import get_settings

        key = get_settings().LLM_API_KEY.get_secret_value()
    except Exception:
        return message
    return message.replace(key, "[redacted]") if key else message


class EventBroker:
    """Fan-out of persisted events to live subscribers, keyed by summon id."""

    def __init__(self) -> None:
        self._subs: dict[str, set[asyncio.Queue[EventRecord]]] = defaultdict(set)

    def subscribe(self, summon_id: str) -> asyncio.Queue[EventRecord]:
        q: asyncio.Queue[EventRecord] = asyncio.Queue()
        self._subs[summon_id].add(q)
        return q

    def unsubscribe(self, summon_id: str, q: asyncio.Queue[EventRecord]) -> None:
        subs = self._subs.get(summon_id)
        if subs is None:
            return
        subs.discard(q)
        if not subs:
            del self._subs[summon_id]

    def publish(self, summon_id: str, rec: EventRecord) -> None:
        for q in list(self._subs.get(summon_id, ())):
            q.put_nowait(rec)


broker = EventBroker()


def persist_event(
    session_factory: sessionmaker[Session],
    summon_id: str,
    stage: str,
    level: str,
    message: str,
    progress: int | None = None,
) -> EventRecord:
    """Blocking insert; returns the stored record."""
    if level not in LEVELS:
        raise ValueError(f"invalid event level: {level!r}")
    if progress is not None:
        progress = max(0, min(100, int(progress)))
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    with session_factory() as session:
        row = Event(
            summon_id=summon_id,
            stage=stage[:32],
            level=level,
            message=_redact(message)[:MAX_MESSAGE_CHARS],
            progress=progress,
            created_at=now,
        )
        session.add(row)
        session.commit()
        return _record(row)


async def emit(
    session_factory: sessionmaker[Session],
    summon_id: str,
    stage: str,
    level: str,
    message: str,
    progress: int | None = None,
) -> EventRecord:
    """Persist an event, then deliver it to live subscribers.

    Call from async pipeline tasks. Persistence runs in a worker thread; the
    fan-out happens on the calling loop after the commit, so any event a
    subscriber sees is already replayable.
    """
    rec = await run_in_threadpool(
        persist_event, session_factory, summon_id, stage, level, message, progress
    )
    broker.publish(summon_id, rec)
    return rec


def fetch_events_after(
    session: Session, summon_id: str, after: int, limit: int | None = None
) -> list[EventRecord]:
    """Stored events with ``id > after``, ascending by id (Property 12)."""
    stmt = (
        select(Event)
        .where(Event.summon_id == summon_id, Event.id > after)
        .order_by(Event.id)
    )
    if limit is not None:
        stmt = stmt.limit(limit)
    return [_record(r) for r in session.scalars(stmt).all()]


def _load_batch(
    session_factory: sessionmaker[Session], summon_id: str, after: int
) -> list[EventRecord]:
    with session_factory() as session:
        return fetch_events_after(session, summon_id, after, REPLAY_BATCH)


async def event_stream(
    session_factory: sessionmaker[Session],
    summon_id: str,
    after: int = 0,
    keepalive_s: float = 15.0,
):
    """Yield SSE frames: persisted events with id > ``after``, then live ones.

    Subscribes before replaying so nothing emitted during replay is lost; ids
    already sent are skipped, so no duplicates.
    """
    q = broker.subscribe(summon_id)
    last = after
    try:
        while True:
            batch = await run_in_threadpool(_load_batch, session_factory, summon_id, last)
            for rec in batch:
                last = rec.id
                yield format_sse(rec)
            if len(batch) < REPLAY_BATCH:
                break
        while True:
            try:
                rec = await asyncio.wait_for(q.get(), timeout=keepalive_s)
            except asyncio.TimeoutError:
                yield KEEPALIVE
                continue
            if rec.id > last:
                last = rec.id
                yield format_sse(rec)
    finally:
        broker.unsubscribe(summon_id, q)
