"""Stage code + harness into a temp dir and run a unit in the sandbox (Req 4.2).

Layout of the staged directory (mounted read-only at ``/work``)::

    code/                 copy of the project source
    _seance_harness/      harness.py / harness.mjs
    input.json            case envelope or list of envelopes

Protocol (see ``harness/harness.py``): each case is ``{"args": [], "kwargs": {}}``
and each result is ``{"ok": true, "value": V}`` or
``{"ok": false, "error_type": C, "message": M}``.
"""

from __future__ import annotations

import json
import os
import shutil
import stat
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional, Sequence, Union

from app.sandbox.runner import SandboxError, run_sandbox

HARNESS_DIR = Path(__file__).resolve().parent / "harness"
MOUNT = "/work"

_HARNESS_FILES = {
    "py2": ("harness.py", ["python"]),
    "py3": ("harness.py", ["python"]),
    "node": ("harness.mjs", ["node"]),
}
_IGNORE = shutil.ignore_patterns(".git", "__pycache__", "node_modules", "*.pyc")

Case = dict  # {"args": [...], "kwargs": {...}}
Result = dict  # {"ok": bool, "value" | "error_type", "message"}


@dataclass
class HarnessOutcome:
    """Parsed outcome of one harness invocation."""

    results: list[Result] = field(default_factory=list)
    error: Optional[str] = None  # set when the harness itself failed

    @property
    def ok(self) -> bool:
        return self.error is None


def make_case(*args: Any, **kwargs: Any) -> Case:
    return {"args": list(args), "kwargs": dict(kwargs)}


def parse_output(stdout: str, expected: int) -> list[Result]:
    """Parse the harness' last non-empty stdout line into ``expected`` results."""
    lines = [ln for ln in stdout.splitlines() if ln.strip()]
    if not lines:
        raise ValueError("harness produced no output")
    data = json.loads(lines[-1])
    results = data if isinstance(data, list) else [data]
    if len(results) != expected or not all(isinstance(r, dict) and "ok" in r for r in results):
        raise ValueError("malformed harness output")
    return results


def _open_perms(root: Path) -> None:
    """Make staged files readable by the unprivileged container user."""
    for dirpath, _dirnames, filenames in os.walk(root):
        os.chmod(dirpath, 0o755)
        for name in filenames:
            p = os.path.join(dirpath, name)
            if not os.path.islink(p):
                os.chmod(p, stat.S_IRUSR | stat.S_IWUSR | stat.S_IRGRP | stat.S_IROTH)


def stage(runtime: str, code_dir: Union[str, os.PathLike], cases: Sequence[Case], dest: Path) -> None:
    if runtime not in _HARNESS_FILES:
        raise SandboxError(f"unknown runtime: {runtime!r}")
    src = Path(code_dir)
    if not src.is_dir():
        raise SandboxError("code_dir is not an existing directory")
    shutil.copytree(src, dest / "code", ignore=_IGNORE, symlinks=False)
    hdir = dest / "_seance_harness"
    hdir.mkdir()
    fname = _HARNESS_FILES[runtime][0]
    shutil.copy2(HARNESS_DIR / fname, hdir / fname)
    (dest / "input.json").write_text(
        json.dumps(list(cases), sort_keys=True, ensure_ascii=True), encoding="utf-8"
    )
    _open_perms(dest)


def build_command(runtime: str, unit: str, legacy_dom: bool = False) -> list[str]:
    fname, interp = _HARNESS_FILES[runtime]
    cmd = [
        *interp, f"{MOUNT}/_seance_harness/{fname}",
        "--code-dir", f"{MOUNT}/code",
        "--unit", unit,
        "--input", f"{MOUNT}/input.json",
    ]
    if legacy_dom and runtime == "node":
        cmd.append("--legacy")
    return cmd


DOM_TIMEOUT_MIN_S = 30
DOM_MAX_OUTPUT_BYTES = 1024 * 1024


def run_dom(
    code_dir: Union[str, os.PathLike],
    payload: dict,
) -> dict:
    """Run DOM scenarios (``dom_harness.mjs``) in the node sandbox, one container.

    ``payload`` is ``{"side": "legacy"|"modern", "module": ..., "scenarios": [...]}``.
    Returns the harness' JSON object (``{"ok": True, "results": [...]}``); a
    timeout, crash or malformed output returns ``{"ok": False, "error_type": ..,
    "message": ..}`` instead of raising (invalid arguments raise ``SandboxError``).
    """
    from app.config import get_settings

    src = Path(code_dir)
    if not src.is_dir():
        raise SandboxError("code_dir is not an existing directory")
    tmp = Path(tempfile.mkdtemp(prefix="seance-dom-"))
    try:
        shutil.copytree(src, tmp / "code", ignore=_IGNORE, symlinks=False)
        hdir = tmp / "_seance_harness"
        hdir.mkdir()
        shutil.copy2(HARNESS_DIR / "dom_harness.mjs", hdir / "dom_harness.mjs")
        (tmp / "input.json").write_text(
            json.dumps(payload, sort_keys=True, ensure_ascii=True), encoding="utf-8"
        )
        _open_perms(tmp)
        cmd = [
            "node", f"{MOUNT}/_seance_harness/dom_harness.mjs",
            "--code-dir", f"{MOUNT}/code", "--input", f"{MOUNT}/input.json",
        ]
        timeout = max(get_settings().SANDBOX_TIMEOUT_S, DOM_TIMEOUT_MIN_S)
        res = run_sandbox("node", str(tmp), cmd, timeout_s=timeout, max_output_bytes=DOM_MAX_OUTPUT_BYTES)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    if res.timed_out:
        return {"ok": False, "error_type": "Timeout", "message": "timeout"}
    lines = [ln for ln in res.stdout.splitlines() if ln.strip()]
    try:
        data = json.loads(lines[-1])
        if not isinstance(data, dict) or "ok" not in data:
            raise ValueError("malformed")
        return data
    except (ValueError, IndexError):
        tail = (res.stderr or "").strip().splitlines()[-1:] or [""]
        return {
            "ok": False, "error_type": "HarnessError",
            "message": f"malformed harness output (exit code {res.exit_code}) {tail[0][:200]}".strip(),
        }


def run_unit(
    runtime: str,
    code_dir: Union[str, os.PathLike],
    unit: str,
    cases: Sequence[Case],
    *,
    legacy_dom: bool = False,
) -> HarnessOutcome:
    """Run ``unit`` ("module:func" / "file.js:func") on every case in one container.

    A timeout, crash, or malformed output yields ``HarnessOutcome(error=...)``
    rather than an exception; invalid arguments raise ``SandboxError``.
    """
    if not cases:
        return HarnessOutcome()
    tmp = Path(tempfile.mkdtemp(prefix="seance-harness-"))
    try:
        stage(runtime, code_dir, cases, tmp)
        res = run_sandbox(runtime, str(tmp), build_command(runtime, unit, legacy_dom))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    if res.timed_out:
        return HarnessOutcome(error="timeout")
    try:
        return HarnessOutcome(parse_output(res.stdout, len(cases)))
    except ValueError as exc:
        return HarnessOutcome(error=f"{exc} (exit code {res.exit_code})")
