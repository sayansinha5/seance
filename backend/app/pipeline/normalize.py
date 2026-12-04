"""Output normalization and equivalence for differential verification (Req 4.2).

``normalize`` maps a harness result (or any value) to a canonical,
JSON-serializable form:

* Py2 ``str``/``unicode``/``bytes`` -> text; ``long``/``int`` -> int.
* Integral finite floats become ints (so ``1.0`` and ``1`` agree across
  Py2/Py3/Node); other floats are rounded to 12 significant digits.
* NaN/inf become ``{"__float__": "nan"|"inf"|"-inf"}``.
* tuples -> lists, sets -> sorted lists, dict keys -> text and sorted.
* Result envelopes ``{"ok", "value" | "error_type", "message"}``: errors keep
  only the category (message dropped).

``equivalent`` compares two results with relative float tolerance 1e-9. It is
pure, deterministic, reflexive and symmetric (not transitive, by nature of
tolerances).
"""

from __future__ import annotations

import json
import math
from typing import Any

REL_TOL = 1e-9
_SIG_DIGITS = 12
_MAX_EXACT_INT_FLOAT = 2.0**53
_ENVELOPE_KEYS = {"ok", "value", "error_type", "message"}
_FLOAT_MARK = "__float__"
_FLOAT_NAMES = {"nan", "inf", "-inf"}


def _text(b: bytes) -> str:
    try:
        return b.decode("utf-8")
    except UnicodeDecodeError:
        return b.decode("latin-1")


def _norm_float(x: float) -> Any:
    if math.isnan(x):
        return {_FLOAT_MARK: "nan"}
    if math.isinf(x):
        return {_FLOAT_MARK: "inf" if x > 0 else "-inf"}
    if x == int(x) and abs(x) < _MAX_EXACT_INT_FLOAT:
        return int(x)
    return float(f"{x:.{_SIG_DIGITS - 1}e}")


def _sort_key(v: Any) -> str:
    return json.dumps(v, sort_keys=True, ensure_ascii=True)


def _is_float_mark(v: Any) -> bool:
    return isinstance(v, dict) and len(v) == 1 and v.get(_FLOAT_MARK) in _FLOAT_NAMES


def _norm_key(k: Any) -> str:
    n = _norm(k)
    return n if isinstance(n, str) else _sort_key(n)


def _norm(v: Any) -> Any:
    if v is None or isinstance(v, bool):
        return v
    if isinstance(v, int):
        return int(v)
    if isinstance(v, float):
        return _norm_float(v)
    if isinstance(v, str):
        return v
    if isinstance(v, (bytes, bytearray)):
        return _text(bytes(v))
    if isinstance(v, (list, tuple)):
        return [_norm(i) for i in v]
    if isinstance(v, (set, frozenset)):
        return sorted((_norm(i) for i in v), key=_sort_key)
    if isinstance(v, dict):
        if _is_float_mark(v):
            return {_FLOAT_MARK: v[_FLOAT_MARK]}
        out: dict[str, Any] = {}
        for k in sorted(v, key=lambda k: _norm_key(k)):
            out[_norm_key(k)] = _norm(v[k])
        return dict(sorted(out.items()))
    return str(v)


def _is_envelope(v: Any) -> bool:
    return (
        isinstance(v, dict)
        and isinstance(v.get("ok"), bool)
        and set(v) <= _ENVELOPE_KEYS
        and (("value" in v) if v["ok"] else ("error_type" in v))
    )


def normalize(result: Any) -> Any:
    """Return the canonical form of a harness result or raw value. Idempotent."""
    if _is_envelope(result):
        if result["ok"]:
            return {"ok": True, "value": _norm(result["value"])}
        return {"ok": False, "error_type": _norm_key(result["error_type"])}
    return _norm(result)


def _num(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _close(a: Any, b: Any) -> bool:
    if isinstance(a, int) and isinstance(b, int):
        return a == b
    try:
        return math.isclose(float(a), float(b), rel_tol=REL_TOL, abs_tol=0.0)
    except OverflowError:
        return False


def _eq(a: Any, b: Any) -> bool:
    if _num(a) and _num(b):
        return _close(a, b)
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(_eq(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_eq(a[k], b[k]) for k in a)
    if type(a) is not type(b):
        return False
    return a == b


def equivalent(a: Any, b: Any) -> bool:
    """True if two results are equal after normalization (float rel tol 1e-9)."""
    return _eq(normalize(a), normalize(b))
