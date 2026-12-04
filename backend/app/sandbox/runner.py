"""Docker sandbox runner (Req 4.7, 10.1).

Runs code in a container with no network, bounded memory/CPU/pids, a read-only
root filesystem, a tmpfs ``/tmp`` and a wall-clock timeout. The host code
directory is bind-mounted read-only at ``/work``. No host environment variable
is forwarded to the container, so ``LLM_API_KEY`` can never leak into it.
"""

from __future__ import annotations

import os
import re
import subprocess
import threading
import time
import uuid
from dataclasses import dataclass
from typing import Optional, Sequence

IMAGES = {
    "py2": "seance-py2",
    "py3": "seance-py3",
    "node": "seance-node",
}

DOCKER_BIN = "docker"
DEFAULT_MAX_OUTPUT_BYTES = 64 * 1024
CPUS = "0.5"
PIDS_LIMIT = "64"
MOUNT_TARGET = "/work"

_FORBIDDEN_ENV = re.compile(r"(KEY|SECRET|TOKEN|PASSWORD|CREDENTIAL|^LLM_)", re.I)
_ENV_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_BAD_PATH_CHARS = re.compile(r"[,\"'\x00\r\n]")


class SandboxError(ValueError):
    """Raised for invalid sandbox inputs."""


@dataclass
class ExecResult:
    """Raw outcome of one process execution."""

    exit_code: Optional[int]
    stdout: bytes = b""
    stderr: bytes = b""
    timed_out: bool = False


@dataclass
class SandboxResult:
    exit_code: Optional[int]
    stdout: str
    stderr: str
    timed_out: bool
    duration: float
    truncated: bool = False


def _drain(stream, limit: int, sink: bytearray) -> None:
    """Read a stream to EOF, keeping at most ``limit`` bytes."""
    try:
        while True:
            chunk = stream.read(8192)
            if not chunk:
                break
            room = limit - len(sink)
            if room > 0:
                sink.extend(chunk[:room])
    except (OSError, ValueError):
        pass


def _execute(argv: Sequence[str], timeout_s: float, max_bytes: int) -> ExecResult:
    """Run an argument-list subprocess (never a shell) with capped output."""
    proc = subprocess.Popen(
        list(argv),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        shell=False,
    )
    out, err = bytearray(), bytearray()
    threads = [
        threading.Thread(target=_drain, args=(proc.stdout, max_bytes, out), daemon=True),
        threading.Thread(target=_drain, args=(proc.stderr, max_bytes, err), daemon=True),
    ]
    for t in threads:
        t.start()
    timed_out = False
    try:
        proc.wait(timeout=timeout_s)
    except subprocess.TimeoutExpired:
        timed_out = True
        proc.kill()
        proc.wait()
    for t in threads:
        t.join(timeout=2)
    return ExecResult(None if timed_out else proc.returncode, bytes(out), bytes(err), timed_out)


def _validate_mount(code_dir: str) -> str:
    if not isinstance(code_dir, (str, os.PathLike)):
        raise SandboxError("code_dir must be a path")
    path = os.path.abspath(os.fspath(code_dir))
    if _BAD_PATH_CHARS.search(path):
        raise SandboxError("code_dir contains forbidden characters")
    if not os.path.isdir(path):
        raise SandboxError("code_dir is not an existing directory")
    return path


def _validate_env(env: Optional[dict]) -> list[str]:
    args: list[str] = []
    for name, value in (env or {}).items():
        if not _ENV_NAME.match(name) or _FORBIDDEN_ENV.search(name):
            raise SandboxError(f"environment variable not allowed: {name!r}")
        if not isinstance(value, str) or "\x00" in value:
            raise SandboxError(f"invalid value for environment variable {name!r}")
        args += ["--env", f"{name}={value}"]
    return args


def build_command(
    runtime: str,
    code_dir: str,
    command: Sequence[str],
    *,
    mem_mb: int,
    name: str,
    env: Optional[dict] = None,
) -> list[str]:
    """Build the ``docker run`` argument list (no shell involved)."""
    image = IMAGES.get(runtime)
    if image is None:
        raise SandboxError(f"unknown runtime: {runtime!r}")
    if not isinstance(mem_mb, int) or isinstance(mem_mb, bool) or mem_mb <= 0:
        raise SandboxError("mem_mb must be a positive integer")
    if not command or any((not isinstance(c, str)) or "\x00" in c for c in command):
        raise SandboxError("command must be a non-empty list of strings")
    path = _validate_mount(code_dir)
    return [
        DOCKER_BIN, "run", "--rm",
        "--name", name,
        "--network", "none",
        "--memory", f"{mem_mb}m",
        "--cpus", CPUS,
        "--pids-limit", PIDS_LIMIT,
        "--read-only",
        "--tmpfs", "/tmp",
        "--cap-drop", "ALL",
        "--security-opt", "no-new-privileges",
        "--mount", f"type=bind,source={path},target={MOUNT_TARGET},readonly",
        "--workdir", MOUNT_TARGET,
        *_validate_env(env),
        image,
        *command,
    ]


def _decode(b: bytes) -> str:
    return b.decode("utf-8", errors="replace")


def run_sandbox(
    runtime: str,
    code_dir: str,
    command: Sequence[str],
    *,
    timeout_s: Optional[int] = None,
    mem_mb: Optional[int] = None,
    env: Optional[dict] = None,
    max_output_bytes: int = DEFAULT_MAX_OUTPUT_BYTES,
) -> SandboxResult:
    """Run ``command`` in the sandbox for ``runtime`` ("py2"|"py3"|"node").

    ``timeout_s``/``mem_mb`` default to ``SANDBOX_TIMEOUT_S``/``SANDBOX_MEM_MB``.
    On timeout the container is force-removed (``docker rm -f``).
    """
    if timeout_s is None or mem_mb is None:
        from app.config import get_settings

        s = get_settings()
        timeout_s = s.SANDBOX_TIMEOUT_S if timeout_s is None else timeout_s
        mem_mb = s.SANDBOX_MEM_MB if mem_mb is None else mem_mb
    if timeout_s <= 0 or max_output_bytes <= 0:
        raise SandboxError("timeout_s and max_output_bytes must be positive")

    name = f"seance-{uuid.uuid4().hex[:16]}"
    argv = build_command(runtime, code_dir, command, mem_mb=mem_mb, name=name, env=env)

    start = time.monotonic()
    res = _execute(argv, float(timeout_s), max_output_bytes)
    duration = time.monotonic() - start

    if res.timed_out:
        try:
            _execute([DOCKER_BIN, "rm", "-f", name], 10.0, 4096)
        except Exception:
            pass  # best effort; --rm handles the normal path

    truncated = len(res.stdout) >= max_output_bytes or len(res.stderr) >= max_output_bytes
    return SandboxResult(
        exit_code=None if res.timed_out else res.exit_code,
        stdout=_decode(res.stdout[:max_output_bytes]),
        stderr=_decode(res.stderr[:max_output_bytes]),
        timed_out=res.timed_out,
        duration=duration,
        truncated=truncated,
    )
