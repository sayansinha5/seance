"""Differential verification of DOM-bound (``dom``) Behavior Units.

jQuery-era projects are mostly inline event handlers (``$('.btn').click(function(){...})``)
with no callable function, so they cannot be tested by calling them. Instead each
unit carries ``scenarios`` (a fixture page, a few steps such as click/input/keydown,
and the elements to observe). Both versions run the same scenarios in jsdom inside
the network-less node sandbox (``sandbox/harness/dom_harness.mjs``):

* legacy: the project's own scripts (plus an offline jQuery from the image when the
  project does not ship one) are evaluated against the fixture page;
* modern: the generated ``<stem>.dom.js`` module's ``mount(root)`` attaches the same
  behavior to the same markup.

A snapshot of the observed values, recorded side effects (alert/XHR/fetch) and the
uncaught-error count is taken before the first step and after each step, and the two
sequences are compared with ``normalize.equivalent``. Only a real difference is a
divergence. A scenario that cannot run on the *legacy* side (page does not load,
selector not in the fixture, nothing observable changes) makes the unit ``skipped``
with a reason; it is never reported as equivalent.

Limits (also in the README): behavior is judged only through the declared
observers; layout, CSS transitions, real network replies and the React component
tree are not compared (the module under test is the framework-free ``mount`` entry,
not the React components).
"""

from __future__ import annotations

import json
import posixpath
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

from app.pipeline.normalize import equivalent
from app.pipeline.spec_models import FROM_PROJECT, BehaviorUnit, Scenario
from app.sandbox.harness_client import run_dom

EQUIVALENT = "equivalent"
DIVERGED = "diverged"
SKIPPED = "skipped"

_HTML_EXTS = (".html", ".htm")
_SCRIPT_SRC = re.compile(r"<script\b[^>]*\bsrc\s*=\s*[\"']([^\"']+)[\"']", re.I)
_LINK_TAG = re.compile(r"<link\b[^>]*>", re.I)
_HREF = re.compile(r"\bhref\s*=\s*[\"']([^\"']+)[\"']", re.I)
_VERSION = re.compile(r"(\d+)\.(\d+)(?:\.\d+)?")
_MAX_FIXTURE = 200_000

DomRunner = Callable[[str, dict], dict]  # (code_dir, payload) -> harness JSON


@dataclass
class DomCounterexample:
    input: dict
    legacy_output: Any
    modern_output: Any


@dataclass
class DomResult:
    outcome: str  # equivalent | diverged | skipped
    scenarios_run: int = 0
    counterexample: Optional[DomCounterexample] = None
    reason: Optional[str] = None
    notes: list[str] = field(default_factory=list)


# ------------------------------------------------------------------- fixtures
def _is_external(ref: str) -> bool:
    return bool(re.match(r"^(?:[a-z][a-z0-9+.-]*:)?//|^data:", ref, re.I))


def _resolve(page: str, ref: str, sources: dict[str, str]) -> Optional[str]:
    clean = re.split(r"[?#]", ref, maxsplit=1)[0]
    if not clean or _is_external(clean):
        return None
    base = "" if clean.startswith("/") else posixpath.dirname(page)
    path = posixpath.normpath(posixpath.join(base, clean.lstrip("/")))
    return path if path in sources and not path.startswith("..") else None


def html_pages(sources: dict[str, str]) -> list[str]:
    return sorted(p for p in sources if p.lower().endswith(_HTML_EXTS))


def pick_page(unit: BehaviorUnit, scenario: Scenario, sources: dict[str, str]) -> Optional[str]:
    if scenario.page:
        return scenario.page if scenario.page in sources else None
    pages = html_pages(sources)
    if unit.file in pages:
        return unit.file
    base = posixpath.basename(unit.file)
    for p in pages:
        if base and base in sources[p]:
            return p
    for p in pages:
        if posixpath.basename(p).lower() in ("index.html", "index.htm"):
            return p
    return pages[0] if pages else None


def _inline_css(page: str, html: str, sources: dict[str, str]) -> str:
    def swap(m: re.Match) -> str:
        tag = m.group(0)
        if not re.search(r"rel\s*=\s*[\"']?stylesheet", tag, re.I):
            return tag
        href = _HREF.search(tag)
        path = _resolve(page, href.group(1), sources) if href else None
        if path is None:
            return tag
        css = sources[path].replace("</style", "<\\/style")
        return f"<style>\n{css}\n</style>"

    return _LINK_TAG.sub(swap, html)


def _jquery_hint(srcs: list[str]) -> str:
    for s in srcs:
        if "jquery" in s.lower() and "migrate" not in s.lower():
            m = _VERSION.search(s)
            if m:
                return "3" if int(m.group(1)) >= 3 else "1"
    return "1"


def build_scenarios(
    unit: BehaviorUnit, sources: dict[str, str]
) -> tuple[list[dict], Optional[str]]:
    """Resolve each scenario into the harness payload form, or return a skip reason."""
    out: list[dict] = []
    for sc in unit.scenarios:
        page = pick_page(unit, sc, sources)
        steps = [s.model_dump() for s in sc.steps]
        observe = [o.model_dump() for o in sc.observe]
        base = {"name": sc.name, "steps": steps, "observe": observe}
        if sc.html == FROM_PROJECT:
            if page is None:
                return [], f"Scenario '{sc.name}': the project has no HTML page to use as the fixture."
            html = _inline_css(page, sources[page], sources)
            if len(html) > _MAX_FIXTURE:
                return [], f"Scenario '{sc.name}': the project page is too large to use as a fixture."
            jq = _jquery_hint(_SCRIPT_SRC.findall(sources[page]))
            out.append({**base, "html": html, "page_dir": posixpath.dirname(page),
                        "discover_scripts": True, "scripts": [], "jquery": jq})
        else:
            if unit.file.lower().endswith(_HTML_EXTS):
                return [], (f"Scenario '{sc.name}': the unit lives in an HTML file; "
                            "use html 'from_project' so its inline scripts run.")
            scripts: list[str] = []
            srcs: list[str] = []
            if page is not None:
                srcs = _SCRIPT_SRC.findall(sources[page])
                for s in srcs:
                    r = _resolve(page, s, sources)
                    if r and r.lower().endswith(".js") and r not in scripts:
                        scripts.append(r)
            if unit.file not in scripts:
                scripts.append(unit.file)
            fixture = f"<!DOCTYPE html><html><head></head><body>{sc.html}</body></html>"
            out.append({**base, "html": fixture, "page_dir": "", "discover_scripts": False,
                        "scripts": scripts, "jquery": _jquery_hint(srcs)})
    return out, None


def find_dom_module(unit_file: str, modern: dict[str, str]) -> Optional[str]:
    """Generated ``<stem>.dom.js|mjs`` for a legacy file (or the only dom module)."""
    stem = posixpath.splitext(unit_file)[0]
    for ext in (".dom.js", ".dom.mjs"):
        if stem + ext in modern:
            return stem + ext
    all_dom = [p for p in modern if p.endswith((".dom.js", ".dom.mjs"))]
    return all_dom[0] if len(all_dom) == 1 else None


def dom_module_path(unit_file: str) -> str:
    return posixpath.splitext(unit_file)[0] + ".dom.js"


# ------------------------------------------------------------------ comparing
def readable(snapshot: dict, observe: list[dict]) -> dict:
    """Snapshot as ``{"<selector> [what]": value, ...}`` for display and prompts."""
    out: dict[str, Any] = {}
    for ob, val in zip(observe, snapshot.get("obs", [])):
        out[f"{ob['selector']} [{ob['what']}]"] = val
    if snapshot.get("effects"):
        out["side effects"] = snapshot["effects"]
    if snapshot.get("errors"):
        out["uncaught errors"] = snapshot["errors"]
    if snapshot.get("step_ok") is False:
        out["step"] = "target element not found"
    return out


def _key(v: Any) -> str:
    return json.dumps(v, sort_keys=True, default=str)


def _step_label(sc: dict, k: int) -> str:
    if k == 0:
        return "after load"
    s = sc["steps"][k - 1]
    target = f" {s['selector']}" if s.get("selector") else ""
    val = f" {s['value']!r}" if s.get("value") not in (None, "") else ""
    return f"after step {k}: {s['action']}{target}{val}"


def compare_scenario(sc: dict, legacy: dict, modern: dict) -> tuple[str, Optional[DomCounterexample], Optional[str]]:
    """-> (equivalent|diverged|skipped, counterexample, reason)."""
    if not legacy.get("ok"):
        why = f"{legacy.get('error_type', 'Error')}: {legacy.get('message', '')}"
        return SKIPPED, None, f"Scenario '{sc['name']}': the legacy page did not run in the test browser ({why[:200]})"
    lsnaps = legacy["snapshots"]
    for k, snap in enumerate(lsnaps):
        if snap.get("step_ok") is False:
            s = sc["steps"][k - 1]
            return SKIPPED, None, (
                f"Scenario '{sc['name']}': step {k} ({s['action']} {s.get('selector', '')}) "
                "found no element in the legacy fixture.")
    if all(_key(s) == _key(lsnaps[0]) for s in lsnaps):
        return SKIPPED, None, (
            f"Scenario '{sc['name']}': nothing observable changed in the legacy page, "
            "so it proves nothing.")
    base_input = {"kind": "dom", "scenario": sc["name"], "steps": sc["steps"]}
    if not modern.get("ok"):
        err = {"error": f"{modern.get('error_type', 'Error')}: {modern.get('message', '')}"[:300],
               "phase": modern.get("phase", "")}
        return DIVERGED, DomCounterexample(
            {**base_input, "at": "modern module did not run"},
            readable(lsnaps[0], sc["observe"]), err), None
    msnaps = modern["snapshots"]
    for k, (a, b) in enumerate(zip(lsnaps, msnaps)):
        if not equivalent(a, b):
            ce_in = {**base_input, "steps": sc["steps"][:k], "at": _step_label(sc, k)}
            return DIVERGED, DomCounterexample(
                ce_in, readable(a, sc["observe"]), readable(b, sc["observe"])), None
    if len(msnaps) != len(lsnaps):
        return DIVERGED, DomCounterexample({**base_input, "at": "snapshot count"}, len(lsnaps), len(msnaps)), None
    return EQUIVALENT, None, None


def run_dom_unit(
    unit: BehaviorUnit,
    *,
    sources: dict[str, str],
    legacy_dir: str,
    modern_dir: str,
    module: str,
    runner: DomRunner = run_dom,
) -> DomResult:
    """Run every scenario of ``unit`` on both versions (two container launches)."""
    scenarios, err = build_scenarios(unit, sources)
    if err:
        return DomResult(SKIPPED, 0, reason=err)
    lo = runner(legacy_dir, {"side": "legacy", "scenarios": scenarios})
    if not lo.get("ok"):
        return DomResult(SKIPPED, 0, reason=f"Sandbox error (legacy): {lo.get('message', lo.get('error_type'))}"[:300])
    mo = runner(modern_dir, {"side": "modern", "module": module, "scenarios": scenarios})
    if not mo.get("ok"):
        return DomResult(SKIPPED, 0, reason=f"Sandbox error (modern): {mo.get('message', mo.get('error_type'))}"[:300])
    lres, mres = lo.get("results", []), mo.get("results", [])
    if len(lres) != len(scenarios) or len(mres) != len(scenarios):
        return DomResult(SKIPPED, 0, reason="Sandbox error: malformed harness output.")

    notes: list[str] = []
    skip_reasons: list[str] = []
    first_ce: Optional[DomCounterexample] = None
    run = 0
    for sc, a, b in zip(scenarios, lres, mres):
        verdict, ce, reason = compare_scenario(sc, a, b)
        if verdict == SKIPPED:
            skip_reasons.append(reason or "scenario skipped")
            continue
        run += 1
        if a.get("notes", {}).get("unresolved"):
            notes.append("External scripts not available offline: " + ", ".join(a["notes"]["unresolved"]))
        if verdict == DIVERGED and first_ce is None:
            first_ce = ce
    if first_ce is not None:
        return DomResult(DIVERGED, run, first_ce, notes=notes)
    if run == 0:
        return DomResult(SKIPPED, 0, reason=" ".join(skip_reasons)[:480] or "No scenario could be run.", notes=notes)
    return DomResult(EQUIVALENT, run, notes=notes)
