"""Safe zip extraction (Req 1.2, 1.4, 10.2).

Rejects path traversal, absolute paths, symlinks/special files, encrypted and
nested archives, zip bombs, and projects over the size / file-count limits.
Extraction happens in memory; nothing is written to disk.
"""
from __future__ import annotations

import io
import posixpath
import re
import stat
import zipfile

# Defaults (Req 1.2 / 1.4). The app uses MAX_UPLOAD_MB / MAX_SOURCE_MB from
# app.config instead; these apply when no explicit limit is passed.
MAX_ARCHIVE_BYTES = 10 * 1024 * 1024  # compressed upload / archive
MAX_TOTAL_BYTES = 8 * 1024 * 1024  # uncompressed source
MAX_FILES = 200  # Req 1.4
MAX_ENTRIES = MAX_FILES * 5  # cap on central-directory entries incl. directories
MAX_RATIO = 100  # per-file uncompressed/compressed ratio (zip-bomb guard)
RATIO_MIN_BYTES = 64 * 1024  # ratio only checked above this size
MAX_PATH_LEN = 255

_NESTED_ARCHIVE_EXTS = frozenset(
    {".zip", ".jar", ".war", ".gz", ".tgz", ".bz2", ".xz", ".tar", ".7z", ".rar", ".whl", ".egg"}
)
_DRIVE_RE = re.compile(r"^[A-Za-z]:")
_CHUNK = 64 * 1024


class ArchiveError(Exception):
    """Error carrying a `{code, message}` payload (no stack traces exposed)."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def _mb(n: int) -> int:
    return n // (1024 * 1024)


def _unsafe(name: str, why: str) -> ArchiveError:
    return ArchiveError("unsafe_archive", f"Archive rejected: unsafe entry ({why}).")


def _normalize(name: str) -> str:
    """Return a safe relative posix path for a file entry or raise."""
    if "\x00" in name:
        raise _unsafe(name, "NUL byte in path")
    p = name.replace("\\", "/")
    if p.startswith("/") or _DRIVE_RE.match(p):
        raise _unsafe(name, "absolute path")
    parts = [s for s in p.split("/") if s not in ("", ".")]
    if not parts:
        raise _unsafe(name, "empty path")
    if any(s == ".." for s in parts):
        raise _unsafe(name, "path traversal")
    norm = "/".join(parts)
    if len(norm) > MAX_PATH_LEN:
        raise _unsafe(name, "path too long")
    return norm


def _strip_top_dir(files: dict[str, bytes]) -> dict[str, bytes]:
    if not files:
        return files
    tops = {p.split("/", 1)[0] for p in files}
    if len(tops) != 1 or any("/" not in p for p in files):
        return files
    return {p.split("/", 1)[1]: c for p, c in files.items()}


def _read_zip(data: bytes, max_total: int) -> dict[str, bytes]:
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except (zipfile.BadZipFile, ValueError, OSError):
        raise ArchiveError("invalid_archive", "Not a valid .zip archive.") from None
    with zf:
        infos = zf.infolist()
        if len(infos) > MAX_ENTRIES:
            raise ArchiveError(
                "archive_too_many_files",
                f"Archive exceeds the {MAX_FILES} file limit.",
            )
        entries: list[tuple[zipfile.ZipInfo, str]] = []
        for info in infos:
            mode = info.external_attr >> 16
            if stat.S_ISLNK(mode):
                raise _unsafe(info.filename, "symlink")
            if info.is_dir():
                _normalize(info.filename)  # still validate the path
                continue
            if stat.S_IFMT(mode) and not stat.S_ISREG(mode):
                raise _unsafe(info.filename, "special file")
            if info.flag_bits & 0x1:
                raise ArchiveError("unsafe_archive", "Archive rejected: encrypted entries.")
            norm = _normalize(info.filename)
            if posixpath.splitext(norm.lower())[1] in _NESTED_ARCHIVE_EXTS:
                raise ArchiveError(
                    "unsafe_archive", "Archive rejected: nested archives are not allowed."
                )
            entries.append((info, norm))

        if len(entries) > MAX_FILES:
            raise ArchiveError(
                "archive_too_many_files",
                f"Project exceeds the {MAX_FILES} file limit.",
            )
        declared = sum(i.file_size for i, _ in entries)
        too_big = ArchiveError(
            "archive_too_large",
            f"Project exceeds the {_mb(max_total)} MB source limit.",
        )
        if declared > max_total:
            raise too_big

        files: dict[str, bytes] = {}
        seen: set[str] = set()
        total = 0
        for info, norm in entries:
            key = norm.lower()
            if key in seen:
                raise _unsafe(info.filename, "duplicate path")
            seen.add(key)
            if (
                info.file_size > RATIO_MIN_BYTES
                and info.file_size > MAX_RATIO * max(info.compress_size, 1)
            ):
                raise ArchiveError("unsafe_archive", "Archive rejected: suspicious compression ratio.")
            # Enforce limits on actual bytes; declared sizes can lie.
            buf = bytearray()
            try:
                with zf.open(info) as fh:
                    while True:
                        chunk = fh.read(_CHUNK)
                        if not chunk:
                            break
                        buf.extend(chunk)
                        total += len(chunk)
                        if len(buf) > info.file_size or total > max_total:
                            raise too_big
            except ArchiveError:
                raise
            except (zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError, OSError, ValueError):
                raise ArchiveError("invalid_archive", "Archive is corrupt or unsupported.") from None
            files[norm] = bytes(buf)
    return _strip_top_dir(files)


def safe_extract(
    data: bytes,
    *,
    max_archive_bytes: int | None = None,
    max_total_bytes: int | None = None,
) -> dict[str, bytes]:
    """Safely extract a zip given as bytes (an upload or `github.fetch_repo`).

    Returns `{relative_posix_path: content}` in memory, with a single top-level
    directory stripped. Raises ArchiveError (`{code, message}`).
    """
    # Limits default to the module constants; the upload/GitHub routes pass the
    # configured values.
    max_archive = MAX_ARCHIVE_BYTES if max_archive_bytes is None else max_archive_bytes
    max_total = MAX_TOTAL_BYTES if max_total_bytes is None else max_total_bytes
    if len(data) > max_archive:
        raise ArchiveError(
            "archive_too_large",
            f"Archive exceeds the {_mb(max_archive)} MB limit.",
        )
    return _read_zip(bytes(data), max_total)
