"""Differential-testing harness for Python units (Req 4.2).

Single source that runs unchanged under Python 2.7 (legacy container) and
Python 3 (modern container). Do not use py3-only syntax in this file.

Usage::

    python harness.py --code-dir DIR --unit module[.sub]:func[.attr] --input FILE

``FILE`` holds either one *case envelope* ``{"args": [...], "kwargs": {...}}``
or a JSON list of envelopes (batch). The harness prints exactly one JSON line
on stdout:

* single case -> ``{"ok": true, "value": V}`` or
  ``{"ok": false, "error_type": "ValueError", "message": "..."}``
* batch       -> a JSON list of such results, in input order.

Values are normalised to a canonical JSON form (see ``normalize``): py2
``str``/``unicode`` and ``long``/``int`` collapse to text/int, tuples become
lists, sets become sorted lists, dict keys are sorted, and non-finite floats
become ``{"__float__": "nan"|"inf"|"-inf"}``. Exceptions are reported by
category (builtin class name), never compared by message. Anything the unit
prints goes to stderr so stdout carries only the result line.
"""

from __future__ import print_function

import argparse
import importlib
import json
import math
import sys

try:  # Python 2
    text_type = unicode  # noqa: F821
    integer_types = (int, long)  # noqa: F821
except NameError:  # Python 3
    text_type = str
    integer_types = (int,)

try:
    import __builtin__ as _builtins  # Python 2
except ImportError:
    import builtins as _builtins  # Python 3

# Names that differ between py2 and py3 are folded to the py3 category.
_CATEGORY_ALIASES = {
    "IOError": "OSError",
    "EnvironmentError": "OSError",
    "StandardError": "Exception",
}

_MAX_DEPTH = 50


class _Unserializable(Exception):
    pass


def _to_text(b):
    try:
        return bytes(b).decode("utf-8")
    except UnicodeDecodeError:
        return bytes(b).decode("latin-1")


def normalize(value, _depth=0):
    """Return a canonical JSON-compatible form of ``value``."""
    if _depth > _MAX_DEPTH:
        raise _Unserializable("value nested too deeply or cyclic")
    d = _depth + 1
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, integer_types):
        return int(value)
    if isinstance(value, float):
        if math.isnan(value):
            return {"__float__": "nan"}
        if math.isinf(value):
            return {"__float__": "inf" if value > 0 else "-inf"}
        return value
    if isinstance(value, text_type):
        return value
    if isinstance(value, (bytes, bytearray)):  # py2 str, py3 bytes
        return _to_text(value)
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            nk = normalize(k, d)
            if not isinstance(nk, text_type):
                nk = json.dumps(nk, sort_keys=True, separators=(",", ":"))
            out[nk] = normalize(v, d)
        return out
    if isinstance(value, (set, frozenset)):
        items = [normalize(v, d) for v in value]
        items.sort(key=lambda x: json.dumps(x, sort_keys=True, separators=(",", ":")))
        return items
    if isinstance(value, (list, tuple)):
        return [normalize(v, d) for v in value]
    raise _Unserializable("unserializable result of type %s" % type(value).__name__)


def error_category(exc):
    """Name of the first builtin exception class in ``exc``'s MRO."""
    for cls in type(exc).__mro__:
        if getattr(_builtins, cls.__name__, None) is cls:
            return _CATEGORY_ALIASES.get(cls.__name__, cls.__name__)
    return "Exception"


def _error(exc):
    try:
        msg = str(exc)
    except Exception:
        msg = ""
    if not isinstance(msg, text_type):
        msg = _to_text(msg)
    return {"ok": False, "error_type": error_category(exc), "message": msg[:500]}


def resolve(unit, code_dir):
    """Import ``module:attr[.attr]`` with ``code_dir`` on ``sys.path``."""
    if ":" not in unit:
        raise ValueError("unit must look like 'module:function'")
    module_name, attr_path = unit.split(":", 1)
    if code_dir not in sys.path:
        sys.path.insert(0, code_dir)
    target = importlib.import_module(module_name)
    for part in attr_path.split("."):
        target = getattr(target, part)
    if not callable(target):
        raise TypeError("unit %r is not callable" % unit)
    return target


def _call(fn, case):
    try:
        if not isinstance(case, dict):
            raise ValueError("case envelope must be an object")
        args = case.get("args", [])
        kwargs = case.get("kwargs", {})
        if not isinstance(args, list) or not isinstance(kwargs, dict):
            raise ValueError("'args' must be a list and 'kwargs' an object")
        kwargs = dict((str(k), v) for k, v in kwargs.items())
        real_stdout = sys.stdout
        sys.stdout = sys.stderr
        try:
            result = fn(*args, **kwargs)
        finally:
            sys.stdout = real_stdout
        return {"ok": True, "value": normalize(result)}
    except _Unserializable as exc:
        return {"ok": False, "error_type": "UnserializableResult", "message": str(exc)}
    except Exception as exc:
        return _error(exc)


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument("--code-dir", required=True)
    p.add_argument("--unit", required=True)
    p.add_argument("--input", required=True)
    ns = p.parse_args(argv)

    with open(ns.input, "rb") as fh:
        payload = json.loads(fh.read().decode("utf-8"))

    try:
        fn = resolve(ns.unit, ns.code_dir)
    except Exception as exc:
        err = _error(exc)
        out = [err for _ in payload] if isinstance(payload, list) else err
    else:
        if isinstance(payload, list):
            out = [_call(fn, case) for case in payload]
        else:
            out = _call(fn, payload)

    sys.stdout.write(json.dumps(out, sort_keys=True, separators=(",", ":"), ensure_ascii=True))
    sys.stdout.write("\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())
