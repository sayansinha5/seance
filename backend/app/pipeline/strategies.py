"""Strategy descriptors -> Hypothesis strategies.

The LLM only emits a closed-vocabulary JSON descriptor (``ParamDomain``).
Deterministic code here validates it strictly and maps it to Hypothesis, which
generates inputs host-side for both Python and JS units. No LLM-written test
code is generated or eval'd.

Descriptor grammar (per parameter ``{name, type, constraints}``)::

    int    {min, max}                          ints, clamped to +-(2**53-1)
    float  {min, max}                          finite floats only
    str    {min_size, max_size, alphabet}      alphabet: name or literal chars
    bool   {}
    list   {min_size, max_size, items}         items: {type, constraints}
    dict   {min_size, max_size, keys?, values} keys: str spec; values: spec

Sizes are clamped to ``MAX_SIZE``; nesting is limited to ``MAX_DEPTH``.
"""

from __future__ import annotations

import logging
import math
import string
from typing import Any

from app.pipeline.spec_models import BehaviorUnit, normalize_type_name

logger = logging.getLogger(__name__)

MIN_EXAMPLES = 100
MAX_EXAMPLES = 1000
MAX_SIZE = 50
DEFAULT_MAX_SIZE = 10
MAX_DEPTH = 3
MAX_ALPHABET_LEN = 128
INT_BOUND = 2**53 - 1

NAMED_ALPHABETS: dict[str, str] = {
    "ascii": "".join(chr(c) for c in range(32, 127)),
    "printable": string.printable.replace("\x0b", "").replace("\x0c", ""),
    "letters": string.ascii_letters,
    "digits": string.digits,
    "alphanumeric": string.ascii_letters + string.digits,
    "lower": string.ascii_lowercase,
    "upper": string.ascii_uppercase,
}
DEFAULT_ALPHABET = "ascii"

_ALLOWED: dict[str, frozenset[str]] = {
    "int": frozenset({"min", "max"}),
    "float": frozenset({"min", "max"}),
    "str": frozenset({"min_size", "max_size", "alphabet"}),
    "bool": frozenset(),
    "list": frozenset({"min_size", "max_size", "items"}),
    "dict": frozenset({"min_size", "max_size", "keys", "values"}),
}


class StrategyError(ValueError):
    """Invalid strategy descriptor (unknown type/constraint, bad value)."""


def clamp_examples(n: int) -> int:
    """Clamp the example count to the allowed 100..1000 range (Req 4.3)."""
    return max(MIN_EXAMPLES, min(MAX_EXAMPLES, int(n)))


def _num(v: Any, where: str) -> float | int:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise StrategyError(f"{where}: expected a number, got {v!r}")
    if isinstance(v, float) and not math.isfinite(v):
        raise StrategyError(f"{where}: must be finite")
    return v


def _size(c: dict, key: str, default: int, where: str) -> int:
    if key not in c:
        return default
    v = c[key]
    if isinstance(v, bool) or not isinstance(v, int) or v < 0:
        raise StrategyError(f"{where}.{key}: expected a non-negative integer, got {v!r}")
    return min(v, MAX_SIZE)


def _sizes(c: dict, where: str) -> tuple[int, int]:
    lo = _size(c, "min_size", 0, where)
    hi = _size(c, "max_size", max(lo, DEFAULT_MAX_SIZE), where)
    if lo > hi:
        raise StrategyError(f"{where}: min_size {lo} > max_size {hi}")
    return lo, hi


_KEY_ALIASES = {
    "min_length": "min_size", "minlength": "min_size", "min_items": "min_size",
    "max_length": "max_size", "maxlength": "max_size", "max_items": "max_size",
    "minimum": "min", "maximum": "max", "min_value": "min", "max_value": "max",
    "item": "items", "item_type": "items", "element": "items", "elements": "items",
    "key": "keys", "key_type": "keys", "value": "values", "value_type": "values",
}


def _spec(obj: Any, where: str) -> tuple[str, dict]:
    """Read a nested ``{type, constraints}`` node, leniently.

    Accepts a bare type name (``"int"``, ``"list[int]"``) and a node whose
    constraint keys sit beside ``type`` instead of inside ``constraints``.
    """
    if isinstance(obj, str):
        obj = {"type": obj}
    if not isinstance(obj, dict) or "type" not in obj:
        raise StrategyError(f"{where}: expected {{type, constraints}}")
    cons = obj.get("constraints", {})
    if cons is None:
        cons = {}
    if not isinstance(cons, dict):
        raise StrategyError(f"{where}.constraints: expected an object")
    extra = {k: v for k, v in obj.items() if k not in ("type", "constraints")}
    if extra:
        cons = {**extra, **cons}
    return obj["type"], cons


def _lenient_constraints(type_: str, constraints: dict[str, Any], where: str) -> dict[str, Any]:
    """Rename known aliases and drop unsupported keys with a warning."""
    out: dict[str, Any] = {}
    for k, v in constraints.items():
        k2 = _KEY_ALIASES.get(k, k)
        if k2 not in _ALLOWED[type_]:
            logger.warning("strategies: ignoring unsupported constraint %r for %s at %s", k, type_, where)
            continue
        out.setdefault(k2, v)
    return out


def canonicalize(type_: str, constraints: dict[str, Any], where: str = "param", depth: int = 0) -> dict:
    """Validate and return a canonical, fully-defaulted, clamped descriptor node.

    Type aliases (``integer``, ``string``, ``array``, ``list[int]``...) map to the
    six supported types. Unsupported or LLM-style constraint keys are ignored
    with a warning; invalid values (e.g. min > max) still raise ``StrategyError``.
    """
    if depth > MAX_DEPTH:
        raise StrategyError(f"{where}: nesting deeper than {MAX_DEPTH}")
    raw_type = type_
    type_ = normalize_type_name(type_)
    if type_ not in _ALLOWED:
        raise StrategyError(f"{where}: unknown type {type_!r}")
    if constraints is None:
        constraints = {}
    if not isinstance(constraints, dict):
        raise StrategyError(f"{where}: constraints must be an object")
    constraints = dict(constraints)
    # "list[int]" / "array<string>": the element type travels in the type name.
    if type_ == "list" and isinstance(raw_type, str) and "items" not in constraints:
        for op, cl in (("[", "]"), ("<", ">")):
            if op in raw_type and raw_type.rstrip().endswith(cl):
                inner = raw_type[raw_type.index(op) + 1 : raw_type.rstrip().rindex(cl)].strip()
                if inner:
                    constraints["items"] = {"type": inner}
                break
    c = _lenient_constraints(type_, constraints, where)

    if type_ == "int":
        lo = int(_num(c.get("min", -INT_BOUND), f"{where}.min"))
        hi = int(_num(c.get("max", INT_BOUND), f"{where}.max"))
        if isinstance(c.get("min"), float) and c["min"] != lo or isinstance(c.get("max"), float) and c["max"] != hi:
            raise StrategyError(f"{where}: int bounds must be integral")
        lo, hi = max(lo, -INT_BOUND), min(hi, INT_BOUND)
        if lo > hi:
            raise StrategyError(f"{where}: min {lo} > max {hi}")
        return {"type": "int", "min": lo, "max": hi}

    if type_ == "float":
        lo = float(_num(c.get("min", -1e9), f"{where}.min"))
        hi = float(_num(c.get("max", 1e9), f"{where}.max"))
        if lo > hi:
            raise StrategyError(f"{where}: min {lo} > max {hi}")
        return {"type": "float", "min": lo, "max": hi}

    if type_ == "bool":
        return {"type": "bool"}

    lo, hi = _sizes(c, where)

    if type_ == "str":
        alpha = c.get("alphabet", DEFAULT_ALPHABET)
        if not isinstance(alpha, str) or not alpha:
            raise StrategyError(f"{where}.alphabet: expected a non-empty string")
        chars = NAMED_ALPHABETS.get(alpha, alpha)
        if len(chars) > MAX_ALPHABET_LEN:
            raise StrategyError(f"{where}.alphabet: longer than {MAX_ALPHABET_LEN} chars")
        chars = "".join(dict.fromkeys(chars))  # dedupe, keep order
        return {"type": "str", "min_size": lo, "max_size": hi, "alphabet": chars}

    if type_ == "list":
        it_t, it_c = _spec(c.get("items", {"type": "int"}), f"{where}.items")
        return {"type": "list", "min_size": lo, "max_size": hi,
                "items": canonicalize(it_t, it_c, f"{where}.items", depth + 1)}

    # dict
    k_t, k_c = _spec(c.get("keys", {"type": "str"}), f"{where}.keys")
    if normalize_type_name(k_t) != "str":
        logger.warning("strategies: %s.keys must be str (JSON object keys); using str", where)
        k_t, k_c = "str", {}
    v_t, v_c = _spec(c.get("values", {"type": "int"}), f"{where}.values")
    return {"type": "dict", "min_size": lo, "max_size": hi,
            "keys": canonicalize(k_t, k_c, f"{where}.keys", depth + 1),
            "values": canonicalize(v_t, v_c, f"{where}.values", depth + 1)}


def build_descriptor(unit: BehaviorUnit, seed: int = 0, examples: int = 100) -> dict:
    """Validated descriptor JSON for a unit; consumed by the sandbox harness."""
    names: set[str] = set()
    params = []
    for p in unit.input_domain:
        if p.name in names:
            raise StrategyError(f"duplicate parameter name {p.name!r}")
        names.add(p.name)
        node = canonicalize(p.type, p.constraints, p.name)
        params.append({"name": p.name, **node})
    return {"unit": unit.name, "seed": int(seed), "examples": clamp_examples(examples), "params": params}


# ---------------------------------------------------------------- Hypothesis
def to_hypothesis(node: dict):
    """Map a canonical descriptor node to a Hypothesis strategy."""
    from hypothesis import strategies as st

    t = node["type"]
    if t == "int":
        return st.integers(node["min"], node["max"])
    if t == "float":
        return st.floats(node["min"], node["max"], allow_nan=False, allow_infinity=False)
    if t == "bool":
        return st.booleans()
    if t == "str":
        return st.text(alphabet=st.sampled_from(list(node["alphabet"])),
                       min_size=node["min_size"], max_size=node["max_size"])
    if t == "list":
        return st.lists(to_hypothesis(node["items"]), min_size=node["min_size"], max_size=node["max_size"])
    if t == "dict":
        return st.dictionaries(to_hypothesis(node["keys"]), to_hypothesis(node["values"]),
                               min_size=node["min_size"], max_size=node["max_size"])
    raise StrategyError(f"unknown type {t!r}")


def args_strategy(descriptor: dict):
    """Strategy producing a dict {param_name: value} for a whole unit."""
    from hypothesis import strategies as st

    return st.fixed_dictionaries({p["name"]: to_hypothesis(p) for p in descriptor["params"]})

