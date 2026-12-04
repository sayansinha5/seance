"""Legacy project type detection (Req 1.5, 1.6).

`detect_type(files)` takes the `{path: bytes}` mapping from
`archive.safe_extract` and returns `"python2"` or `"jquery"`. Anything else
(no recognizable legacy code, or an ambiguous mix) raises `DetectError`
carrying a `{code, message}` payload that names the supported types.
"""
from __future__ import annotations

import ast
import json
import posixpath
import re
import warnings

# Python 2 markers, matched per line (comment-only lines are skipped).
_PY2_PATTERNS = [
    re.compile(r"^\s*print\s+(?![=(\s])[^\s=].*$"),  # print "x" / print x
    re.compile(r"^\s*print\s*>>"),  # print >>f, x
    re.compile(r"^\s*print\s*$"),  # bare print
    re.compile(r"^\s*except\s+[\w.()\s,]+,\s*\w+\s*:"),  # except X, e:
    re.compile(r"^\s*raise\s+\w+\s*,\s*\S"),  # raise X, "msg"
    re.compile(r"\bxrange\s*\("),
    re.compile(r"\braw_input\s*\("),
    re.compile(r"\bunicode\s*\("),
    re.compile(r"\bunichr\s*\("),
    re.compile(r"\bbasestring\b"),
    re.compile(r"\.has_key\s*\("),
    re.compile(r"\.(?:iteritems|itervalues|iterkeys)\s*\("),
    re.compile(r"\bexecfile\s*\("),
    re.compile(r"\b\d+[lL]\b(?![\w.])"),  # 10L long literal
    re.compile(r"^\s*(?:import|from)\s+(?:urllib2|urlparse|ConfigParser|Queue|StringIO|cPickle|"
               r"httplib|HTMLParser|Tkinter|commands|cookielib|xmlrpclib)\b"),
    re.compile(r"<>"),
]

_JQ_REF = re.compile(r"jquery", re.IGNORECASE)
_JQ_USAGE = [
    re.compile(r"(?<![\w$])\$\s*\(\s*(?:['\"`]|document|window|this|function|\$)"),
    re.compile(r"(?<![\w$])jQuery\s*\("),
    re.compile(r"(?<![\w$])(?:\$|jQuery)\.(?:ajax|get|post|getJSON|each|extend|fn|ready)\b"),
]

_PY_EXTS = (".py",)
_JS_EXTS = (".js", ".html", ".htm")
_SKIP_DIRS = {"node_modules", "vendor", ".git"}


class DetectError(Exception):
    """Error carrying a `{code, message}` payload (no stack traces exposed)."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def _unsupported(detail: str, code: str = "unsupported_type") -> DetectError:
    return DetectError(
        code,
        f"{detail} Supported project types: Python 2 (python2) and jQuery-era "
        "JavaScript (jquery).",
    )


def _text(data: bytes) -> str:
    return data.decode("utf-8", errors="replace")


def _skipped(path: str) -> bool:
    return any(part in _SKIP_DIRS for part in path.split("/")[:-1])


def _is_minified_lib(path: str) -> bool:
    name = posixpath.basename(path).lower()
    return name.startswith("jquery") and name.endswith(".js")


def _py2_evidence(source: str) -> bool:
    """True if a non-comment line of a Python file matches a Py2 marker."""
    return any(
        not line.lstrip().startswith("#") and any(p.search(line) for p in _PY2_PATTERNS)
        for line in source.splitlines()
    )


def _parses_as_py3(source: str) -> bool:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            ast.parse(source)
        return True
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return False


def _count_python2(files: dict[str, bytes]) -> int:
    count = 0
    for path, data in files.items():
        if not path.lower().endswith(_PY_EXTS) or _skipped(path):
            continue
        src = _text(data)
        if _py2_evidence(src):
            count += 1
        elif not _parses_as_py3(src) and re.search(r"^\s*print\s+\S", src, re.M):
            count += 1
    return count


def _count_python3(files: dict[str, bytes]) -> int:
    """`.py` files that parse as Python 3 with no Py2 markers."""
    count = 0
    for path, data in files.items():
        if not path.lower().endswith(_PY_EXTS) or _skipped(path):
            continue
        src = _text(data)
        if not _py2_evidence(src) and _parses_as_py3(src):
            count += 1
    return count


def _count_jquery(files: dict[str, bytes]) -> int:
    count = 0
    for path, data in files.items():
        low = path.lower()
        if _skipped(path):
            continue
        if posixpath.basename(low) == "package.json":
            try:
                pkg = json.loads(_text(data))
                deps = {}
                for key in ("dependencies", "devDependencies"):
                    section = pkg.get(key)
                    if isinstance(section, dict):
                        deps.update(section)
                if any(_JQ_REF.search(str(d)) for d in deps):
                    count += 1
            except (ValueError, AttributeError):
                pass
            continue
        if not low.endswith(_JS_EXTS):
            continue
        if _is_minified_lib(path):
            count += 1
            continue
        src = _text(data)
        if (low.endswith((".html", ".htm")) and _JQ_REF.search(src)) or any(
            p.search(src) for p in _JQ_USAGE
        ):
            count += 1
        elif _JQ_REF.search(src) and low.endswith(".js"):
            count += 1
    return count


def detect_type(files: dict[str, bytes]) -> str:
    """Return `"python2"` or `"jquery"`, or raise `DetectError`."""
    if not files:
        raise _unsupported("The project contains no files.")

    py2 = _count_python2(files)
    jq = _count_jquery(files)

    if py2 and jq:
        if py2 == jq:
            raise _unsupported(
                "Could not determine a single primary type: both Python 2 and "
                "jQuery code were found in equal amounts.",
                "ambiguous_type",
            )
        return "python2" if py2 > jq else "jquery"
    if py2:
        return "python2"
    if jq:
        return "jquery"

    if _count_python3(files):
        raise _unsupported("This looks like a Python 3 project, not legacy Python 2.")
    raise _unsupported("No legacy Python 2 or jQuery code was detected.")
