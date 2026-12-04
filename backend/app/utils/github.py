"""GitHub URL parsing and repository archive download (Req 1.1, 1.3)."""
from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import quote, urlsplit

import httpx

MAX_ARCHIVE_BYTES = 10 * 1024 * 1024  # default; app passes MAX_UPLOAD_MB
CONNECT_TIMEOUT_S = 5.0
READ_TIMEOUT_S = 15.0
MAX_REDIRECTS = 3
API_HOST = "api.github.com"
# Hosts a zipball request may be redirected to.
ALLOWED_DOWNLOAD_HOSTS = frozenset({API_HOST, "codeload.github.com"})

_OWNER_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$")
_REPO_RE = re.compile(r"^[A-Za-z0-9._-]{1,100}$")
_REF_RE = re.compile(r"^[A-Za-z0-9._/-]{1,200}$")
_MAX_URL_LEN = 2048


class GitHubError(Exception):
    """Error carrying a `{code, message}` payload (no stack traces exposed)."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class RepoRef:
    owner: str
    repo: str
    ref: str | None = None

    @property
    def canonical_url(self) -> str:
        return f"https://github.com/{self.owner}/{self.repo}"


def _invalid(detail: str) -> GitHubError:
    return GitHubError(
        "invalid_github_url",
        f"Not a valid public GitHub repository URL: {detail}. "
        "Expected https://github.com/<owner>/<repo>.",
    )


def parse_github_url(url: str) -> RepoRef:
    """Parse a public github.com repo URL; raise GitHubError otherwise."""
    if not isinstance(url, str):
        raise _invalid("URL must be a string")
    url = url.strip()
    if not url or len(url) > _MAX_URL_LEN:
        raise _invalid("empty or too long")
    if any(ord(c) < 0x21 or ord(c) > 0x7E for c in url):
        raise _invalid("contains whitespace or non-ASCII characters")
    try:
        parts = urlsplit(url)
        port = parts.port  # may raise ValueError
    except ValueError:
        raise _invalid("malformed URL") from None
    if parts.scheme != "https":
        raise _invalid("scheme must be https")
    if "@" in parts.netloc or parts.username or parts.password:
        raise _invalid("credentials are not allowed")
    if port is not None or ":" in parts.netloc:
        raise _invalid("ports are not allowed")
    if parts.netloc != "github.com":  # exact, case-sensitive match
        raise _invalid("host must be github.com")
    # urlsplit drops an empty query/fragment ("...?" / "...#"), so check raw.
    if parts.query or parts.fragment or "?" in url or "#" in url:
        raise _invalid("query strings and fragments are not allowed")
    if "%" in parts.path or "\\" in parts.path:
        raise _invalid("encoded or backslash characters are not allowed")

    segs = parts.path.split("/")
    if segs[0] != "":
        raise _invalid("malformed path")
    segs = segs[1:]
    if segs and segs[-1] == "":  # single trailing slash
        segs.pop()
    if len(segs) < 2:
        raise _invalid("missing owner or repository")
    owner, repo = segs[0], segs[1]
    rest = segs[2:]
    if repo.endswith(".git"):
        repo = repo[:-4]
    if not _OWNER_RE.match(owner) or "--" in owner:
        raise _invalid("bad owner name")
    if not _REPO_RE.match(repo) or repo in (".", ".."):
        raise _invalid("bad repository name")

    ref = None
    if rest:
        if rest[0] != "tree" or len(rest) < 2:
            raise _invalid("only /tree/<ref> sub-paths are allowed")
        ref = "/".join(rest[1:])
        if (
            not _REF_RE.match(ref)
            or any(p in ("", ".", "..") for p in ref.split("/"))
        ):
            raise _invalid("bad ref")
    return RepoRef(owner, repo, ref)


def _zipball_url(ref: RepoRef) -> str:
    base = f"https://{API_HOST}/repos/{quote(ref.owner)}/{quote(ref.repo)}/zipball"
    return f"{base}/{quote(ref.ref, safe='/')}" if ref.ref else base


def fetch_repo(url: str, *, max_bytes: int | None = None) -> bytes:
    """Validate `url` and download the repo zipball (default branch or /tree ref).

    `max_bytes` defaults to `MAX_ARCHIVE_BYTES`; the summon route passes the
    configured MAX_UPLOAD_MB. Returns the raw zip bytes for
    `archive.safe_extract`. Raises GitHubError.
    """
    if max_bytes is None:
        max_bytes = MAX_ARCHIVE_BYTES
    ref = parse_github_url(url)
    target = _zipball_url(ref)
    client = httpx.Client(
        timeout=httpx.Timeout(READ_TIMEOUT_S, connect=CONNECT_TIMEOUT_S),
        follow_redirects=False,
    )
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "seance/1.0",
    }
    try:
        for _ in range(MAX_REDIRECTS + 1):
            host = urlsplit(target).hostname
            if urlsplit(target).scheme != "https" or host not in ALLOWED_DOWNLOAD_HOSTS:
                raise GitHubError("fetch_failed", "Unexpected download location.")
            with client.stream("GET", target, headers=headers) as resp:
                if resp.status_code in (301, 302, 303, 307, 308):
                    loc = resp.headers.get("location")
                    if not loc:
                        raise GitHubError("fetch_failed", "Bad redirect from GitHub.")
                    target = str(httpx.URL(target).join(loc))
                    continue
                if resp.status_code in (404, 401):
                    raise GitHubError(
                        "repo_not_found",
                        "Repository not found or not public.",
                    )
                if resp.status_code in (403, 429):
                    raise GitHubError(
                        "github_rate_limited",
                        "GitHub refused the request (rate limit or access denied).",
                    )
                if resp.status_code != 200:
                    raise GitHubError(
                        "fetch_failed",
                        f"GitHub returned HTTP {resp.status_code}.",
                    )
                return _read_capped(resp, max_bytes)
        raise GitHubError("fetch_failed", "Too many redirects from GitHub.")
    except GitHubError:
        raise
    except httpx.TimeoutException:
        raise GitHubError("fetch_timeout", "Timed out fetching the repository.") from None
    except httpx.HTTPError:
        raise GitHubError("fetch_failed", "Could not fetch the repository.") from None
    finally:
        client.close()


def _too_big(max_bytes: int) -> GitHubError:
    return GitHubError(
        "archive_too_large",
        f"Repository archive exceeds the {max_bytes // (1024 * 1024)} MB limit.",
    )


def _read_capped(resp: httpx.Response, max_bytes: int) -> bytes:
    declared = resp.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > max_bytes:
        raise _too_big(max_bytes)
    buf = bytearray()
    for chunk in resp.iter_bytes():
        buf.extend(chunk)
        if len(buf) > max_bytes:
            raise _too_big(max_bytes)
    return bytes(buf)
