"""In-memory sliding-window rate limiter (Req 10.3: 5 summons/hour/user)."""

from __future__ import annotations

import math
import threading
import time
from collections import deque

SUMMON_LIMIT = 5
SUMMON_WINDOW_S = 3600.0
_SWEEP_AT = 10_000  # drop expired keys once this many are tracked


class SlidingWindowLimiter:
    """Allows at most ``limit`` hits per ``window_s`` seconds for each key.

    Rejected hits are not recorded, so they do not extend the lockout.
    """

    def __init__(self, limit: int = SUMMON_LIMIT, window_s: float = SUMMON_WINDOW_S):
        self.limit = limit
        self.window_s = window_s
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _live(self, key: str, now: float) -> deque[float] | None:
        hits = self._hits.get(key)
        if hits is None:
            return None
        cutoff = now - self.window_s
        while hits and hits[0] <= cutoff:
            hits.popleft()
        if not hits:
            del self._hits[key]
            return None
        return hits

    def _wait(self, hits: deque[float] | None, now: float) -> int | None:
        if hits is not None and len(hits) >= self.limit:
            return max(1, math.ceil(hits[0] + self.window_s - now))
        return None

    def _sweep(self, now: float) -> None:
        if len(self._hits) > _SWEEP_AT:  # keys may be attacker-chosen: bound memory
            for k in list(self._hits):
                self._live(k, now)

    def retry_after(self, key: str) -> int | None:
        """Seconds until a slot frees if ``key`` is at its limit, else None.

        Does not record a hit. Pair with ``record`` to count only failures.
        """
        with self._lock:
            now = time.monotonic()
            return self._wait(self._live(key, now), now)

    def record(self, key: str) -> None:
        """Record a hit unconditionally (bounded to ``limit`` entries per key)."""
        with self._lock:
            now = time.monotonic()
            self._sweep(now)
            hits = self._live(key, now)
            if hits is None:
                hits = self._hits[key] = deque()
            if len(hits) < self.limit:
                hits.append(now)

    def reset(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def acquire(self, key: str) -> int | None:
        """Record a hit. Return None if allowed, else seconds until a slot frees."""
        with self._lock:
            now = time.monotonic()
            self._sweep(now)
            hits = self._live(key, now)
            wait = self._wait(hits, now)
            if wait is not None:
                return wait
            if hits is None:
                hits = self._hits[key] = deque()
            hits.append(now)
            return None
