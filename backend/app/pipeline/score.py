"""Equivalence Score (Req 4.8, 4.9; design Property 6).

score = (units `equivalent` or `repaired`) / (units tested), where units tested
are all units whose outcome is not `skipped`. `diverged` units are tested and
count as failures. If no unit was tested the score is ``None`` ("not measured"):
nothing was proven either way, and 0% would wrongly read as "everything
diverged". Otherwise the result is in [0.0, 1.0], rounded to the 4 decimal
places of the ``DECIMAL(5,4)`` column.
"""

from __future__ import annotations

from typing import Iterable, Optional, Union

PASSING = frozenset({"equivalent", "repaired"})
SKIPPED = "skipped"


def _outcome_of(item: object) -> str:
    return item if isinstance(item, str) else str(getattr(item, "outcome", ""))


def compute_equivalence_score(outcomes: Iterable[Union[str, object]]) -> Optional[float]:
    """Score from outcome strings or objects with an ``outcome`` attribute.

    Returns ``None`` when no unit was tested.
    """
    tested = passed = 0
    for item in outcomes:
        o = _outcome_of(item)
        if o == SKIPPED:
            continue
        tested += 1
        if o in PASSING:
            passed += 1
    if tested == 0:
        return None
    return min(1.0, max(0.0, round(passed / tested, 4)))
