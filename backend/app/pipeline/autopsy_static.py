"""Static pre-pass for the Autopsy stage (Requirement 2.4).

Collects the file tree, imports/dependencies and deprecated-API hits (with
file and line numbers) using regex rule tables. Pure text analysis: the source
is never executed, imported or compiled. Output is deterministic.
"""
from __future__ import annotations

import re
import sys
from dataclasses import dataclass, field

from app.pipeline.spec_models import DeprecatedHit

PY_EXTS = (".py",)
JS_EXTS = (".js", ".html", ".htm")
_SKIP_DIRS = {"node_modules", "vendor", ".git", "__pycache__"}


@dataclass(frozen=True)
class Rule:
    api: str
    pattern: re.Pattern[str]
    note: str


def _r(api: str, pattern: str, note: str) -> Rule:
    return Rule(api, re.compile(pattern), note)


_IMP = r"^\s*(?:import|from)\s+(?:[\w.]+\s*,\s*)*"

PYTHON2_RULES: tuple[Rule, ...] = (
    _r("print statement", r"^\s*print\b(?!\s*\()(?!\s*$)(?!\s*[=.,)\]])",
       "print is a function in Python 3; use print(...)"),
    _r("print >>", r"^\s*print\s*>>", "use print(..., file=...)"),
    _r("xrange", r"\bxrange\s*\(", "use range()"),
    _r("unicode", r"(?<![\w.])unicode\s*\(", "use str()"),
    _r("basestring", r"(?<![\w.])basestring\b", "use str"),
    _r("long", r"(?<![\w.])long\s*\(", "int is unbounded in Python 3"),
    _r("raw_input", r"(?<![\w.])raw_input\s*\(", "use input()"),
    _r("reduce builtin", r"(?<![\w.])reduce\s*\(", "import from functools"),
    _r("execfile", r"(?<![\w.])execfile\s*\(", "use exec(open(...).read())"),
    _r("exec statement", r"^\s*exec\s+[\"'\w]", "exec is a function in Python 3"),
    _r("dict.has_key", r"\.has_key\s*\(", "use the `in` operator"),
    _r("dict.iteritems", r"\.iteritems\s*\(", "use .items()"),
    _r("dict.iterkeys", r"\.iterkeys\s*\(", "use .keys()"),
    _r("dict.itervalues", r"\.itervalues\s*\(", "use .values()"),
    _r("except X, e", r"^\s*except\s+[\w.()\s,]*?\w\s*,\s*\w+\s*:",
       "use `except X as e`"),
    _r("raise X, msg", r"^\s*raise\s+[\w.]+\s*,", "use raise X(msg)"),
    _r("backtick repr", r"`[^`\n]+`", "use repr()"),
    _r("<> operator", r"<>", "use !="),
    _r("octal literal", r"(?<![\w.])0[0-7]+\b(?!\.)", "use 0o prefix"),
    _r("long literal", r"\b\d+[lL]\b", "int literals have no L suffix"),
    _r("ur'' literal", r"\bur[\"']", "ur prefix removed"),
    _r("urllib2", _IMP + r"urllib2\b", "use urllib.request"),
    _r("urlparse", _IMP + r"urlparse\b", "use urllib.parse"),
    _r("ConfigParser", _IMP + r"ConfigParser\b", "use configparser"),
    _r("Queue", _IMP + r"Queue\b", "use queue"),
    _r("StringIO", _IMP + r"StringIO\b", "use io.StringIO"),
    _r("cStringIO", _IMP + r"cStringIO\b", "use io"),
    _r("cPickle", _IMP + r"cPickle\b", "use pickle"),
    _r("string.letters", r"\bstring\.(?:letters|lowercase|uppercase|maketrans)\b",
       "removed in Python 3"),
    _r("sys.maxint", r"\bsys\.maxint\b", "use sys.maxsize"),
    _r("os.getcwdu", r"\bos\.getcwdu\s*\(", "use os.getcwd()"),
    _r("itertools.izip", r"\bitertools\.(?:izip|imap|ifilter)\b", "use zip/map/filter"),
)

# Integer-division hint: a bare `/` between operands, in a file that does not
# opt into true division. Heuristic, hence reported as a hint.
_DIV = re.compile(r"[\w)\]]\s*/(?!/)\s*[\w(]")
_FUTURE_DIV = re.compile(r"^\s*from\s+__future__\s+import\s+[^#\n]*\bdivision\b", re.M)

JQUERY_RULES: tuple[Rule, ...] = (
    _r(".live()", r"\.live\s*\(", "removed in 1.9; use .on() with delegation"),
    _r(".die()", r"\.die\s*\(", "removed in 1.9; use .off()"),
    _r(".bind()", r"\.bind\s*\(", "deprecated in 3.0; use .on()"),
    _r(".unbind()", r"\.unbind\s*\(", "deprecated in 3.0; use .off()"),
    _r(".delegate()", r"\.delegate\s*\(", "deprecated in 3.0; use .on()"),
    _r(".undelegate()", r"\.undelegate\s*\(", "deprecated in 3.0; use .off()"),
    _r(".size()", r"\.size\s*\(\s*\)", "removed in 3.0; use .length"),
    _r("$.browser", r"(?:\$|jQuery)\.browser\b", "removed in 1.9; use feature detection"),
    _r("$.boxModel", r"(?:\$|jQuery)\.boxModel\b", "removed in 1.8"),
    _r("$.sub", r"(?:\$|jQuery)\.sub\s*\(", "removed in 1.9"),
    _r(".andSelf()", r"\.andSelf\s*\(", "removed in 3.0; use .addBack()"),
    _r("jqXHR.success/error/complete",
       r"\)\s*\.(?:success|error|complete)\s*\(",
       "removed in 3.0; use .done()/.fail()/.always()"),
    _r("$.ajax success/error callbacks",
       r"\b(?:success|error|complete)\s*:\s*(?:function\b|[\w$.]+\s*[,}])",
       "prefer promise API .done()/.fail()/.always()"),
    _r("$.ajax async:false", r"\basync\s*:\s*false\b", "synchronous XHR is deprecated"),
    _r("$.parseJSON", r"(?:\$|jQuery)\.parseJSON\s*\(", "use JSON.parse"),
    _r("$.isArray", r"(?:\$|jQuery)\.isArray\s*\(", "use Array.isArray"),
    _r("$.isFunction", r"(?:\$|jQuery)\.isFunction\s*\(", "use typeof x === 'function'"),
    _r("$.trim", r"(?:\$|jQuery)\.trim\s*\(", "use String.prototype.trim"),
    _r("$.type", r"(?:\$|jQuery)\.type\s*\(", "deprecated in 3.2"),
    _r(".attr('checked')", r"\.attr\s*\(\s*[\"'](?:checked|selected|disabled)[\"']",
       "use .prop()"),
    _r(".load(handler)", r"\.(?:load|unload|error)\s*\(\s*function\b",
       "event shorthands removed in 3.0; use .on()"),
    _r(".toggle(fn, fn)", r"\.toggle\s*\(\s*function\b", "removed in 1.9"),
    _r(".selector/.context", r"\.(?:selector|context)\b(?!\s*[:(])",
       "removed in 3.0"),
)

_PY_IMPORT = re.compile(r"^\s*import\s+(.+?)\s*(?:#.*)?$")
_PY_FROM = re.compile(r"^\s*from\s+(\.*)([\w.]*)\s+import\b")
_JS_REQUIRE = re.compile(r"""\brequire\s*\(\s*["']([^"']+)["']\s*\)""")
_JS_IMPORT = re.compile(r"""^\s*import\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']""")
_SCRIPT_SRC = re.compile(r"""<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']""", re.I)

# Python 2 stdlib modules that are absent from Python 3's stdlib listing.
_PY2_STDLIB = {
    "urllib2", "urlparse", "ConfigParser", "Queue", "StringIO", "cStringIO",
    "cPickle", "httplib", "HTMLParser", "Tkinter", "commands", "thread",
    "SocketServer", "BaseHTTPServer", "SimpleHTTPServer", "Cookie", "cookielib",
    "xmlrpclib", "md5", "sha", "sets", "itertools", "exceptions", "__builtin__",
    "copy_reg", "anydbm", "dummy_thread", "htmlentitydefs", "repr", "UserDict",
}
_STDLIB = set(getattr(sys, "stdlib_module_names", ())) | _PY2_STDLIB


@dataclass
class StaticResult:
    file_tree: list[str] = field(default_factory=list)
    imports: list[str] = field(default_factory=list)
    dependencies: list[str] = field(default_factory=list)
    deprecated: list[DeprecatedHit] = field(default_factory=list)


def _skipped(path: str) -> bool:
    return any(p in _SKIP_DIRS for p in path.replace("\\", "/").split("/")[:-1])


def _is_minified(path: str) -> bool:
    return path.lower().endswith(".min.js")


def _strip_py_strings(line: str) -> str:
    """Blank out simple single-line string literals so rules ignore their text."""
    return re.sub(r"""(?:[uUbBrR]{0,2})("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')""",
                  lambda m: m.group(0)[0:0] + '""', line)


def _py_code_lines(text: str):
    """Yield (lineno, line) for lines outside comments and triple-quoted strings."""
    in_doc: str | None = None
    for no, raw in enumerate(text.splitlines(), 1):
        line = raw
        if in_doc:
            if in_doc in line:
                in_doc = None
            continue
        for q in ('"""', "'''"):
            if line.count(q) % 2 == 1:
                in_doc = q
                line = line[: line.index(q)]
                break
        if line.strip().startswith("#"):
            continue
        yield no, line


def _scan_python(path: str, text: str) -> tuple[list[DeprecatedHit], set[str]]:
    hits: list[DeprecatedHit] = []
    mods: set[str] = set()
    true_div = bool(_FUTURE_DIV.search(text))
    for no, line in _py_code_lines(text):
        code = line.split("#", 1)[0] if "#" in line and "'" not in line and '"' not in line else line
        bare = _strip_py_strings(code)
        for rule in PYTHON2_RULES:
            target = code if rule.api in ("urllib2", "urlparse") else bare
            if rule.pattern.search(target):
                hits.append(DeprecatedHit(file=path, line=no, api=rule.api, note=rule.note))
        if not true_div and _DIV.search(bare) and not re.match(r"\s*(?:import|from)\b", bare):
            hits.append(DeprecatedHit(
                file=path, line=no, api="integer division",
                note="`/` truncates for ints in Python 2; check intent (use // or true division)"))
        m = _PY_FROM.match(bare)
        if m:
            if not m.group(1) and m.group(2):
                mods.add(m.group(2).split(".")[0])
            continue
        m = _PY_IMPORT.match(bare)
        if m:
            for part in m.group(1).split(","):
                name = part.strip().split(" as ")[0].strip().split(".")[0]
                if re.fullmatch(r"\w+", name):
                    mods.add(name)
    return hits, mods


def _scan_js(path: str, text: str) -> tuple[list[DeprecatedHit], set[str]]:
    hits: list[DeprecatedHit] = []
    mods: set[str] = set()
    in_block = False
    for no, line in enumerate(text.splitlines(), 1):
        code = line
        if in_block:
            if "*/" not in code:
                continue
            code = code.split("*/", 1)[1]
            in_block = False
        code = re.sub(r"/\*.*?\*/", "", code)
        if "/*" in code:
            code = code.split("/*", 1)[0]
            in_block = True
        if code.strip().startswith("//"):
            continue
        for rule in JQUERY_RULES:
            if rule.pattern.search(code):
                hits.append(DeprecatedHit(file=path, line=no, api=rule.api, note=rule.note))
        for rx in (_JS_REQUIRE, _JS_IMPORT, _SCRIPT_SRC):
            for m in rx.finditer(code):
                mods.add(m.group(1).split("?")[0])
    return hits, mods


def _local_modules(paths: list[str]) -> set[str]:
    names: set[str] = set()
    for p in paths:
        parts = p.replace("\\", "/").split("/")
        if p.endswith(".py"):
            names.add(parts[-1][:-3])
        names.update(parts[:-1])
    return names


def run_static_prepass(files: dict[str, str], legacy_type: str) -> StaticResult:
    """Analyse `{path: text}` for `legacy_type` ("python2" or "jquery")."""
    if legacy_type not in ("python2", "jquery"):
        raise ValueError(f"unsupported legacy type: {legacy_type}")
    norm = {p.replace("\\", "/"): t for p, t in files.items()}
    paths = sorted(norm)
    result = StaticResult(file_tree=paths)
    exts = PY_EXTS if legacy_type == "python2" else JS_EXTS
    mods: set[str] = set()
    hits: list[DeprecatedHit] = []
    for path in paths:
        if not path.lower().endswith(exts) or _skipped(path) or _is_minified(path):
            continue
        if legacy_type == "python2":
            h, m = _scan_python(path, norm[path])
        else:
            h, m = _scan_js(path, norm[path])
        hits.extend(h)
        mods |= m
    seen: set[tuple[str, int, str]] = set()
    for h in sorted(hits, key=lambda x: (x.file, x.line, x.api)):
        key = (h.file, h.line, h.api)
        if key not in seen:
            seen.add(key)
            result.deprecated.append(h)
    result.imports = sorted(mods)
    if legacy_type == "python2":
        local = _local_modules(paths)
        result.dependencies = sorted(m for m in mods if m not in _STDLIB and m not in local)
    else:
        result.dependencies = sorted(mods)
    return result
