"""Password hashing and auth tokens (Req 13).

Passwords: argon2id (argon2-cffi defaults), constant-time verification. Tokens:
HS256 JWTs signed with ``AUTH_SECRET``. Nothing here logs or returns a password,
a hash, a token or the secret.
"""

from __future__ import annotations

import time
from typing import Optional

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

COOKIE_NAME = "seance_auth"
_ALGORITHM = "HS256"

_hasher = PasswordHasher()  # argon2id
# Verified against when the email is unknown, so both login paths cost the same.
_DUMMY_HASH = _hasher.hash("seance-dummy-password-for-timing")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: Optional[str]) -> bool:
    """True when ``password`` matches. ``None`` hash (unknown user) always fails
    after doing the same work as a real check."""
    try:
        _hasher.verify(password_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    return password_hash is not None


def needs_rehash(password_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False


def create_token(user_id: int, secret: str, expire_minutes: int) -> str:
    iat = int(time.time())
    claims = {"sub": str(user_id), "iat": iat, "exp": iat + expire_minutes * 60}
    return jwt.encode(claims, secret, algorithm=_ALGORITHM)


def decode_token(token: str, secret: str) -> Optional[int]:
    """The user id for a valid, unexpired token, else None."""
    try:
        claims = jwt.decode(
            token,
            secret,
            algorithms=[_ALGORITHM],
            options={"require": ["exp", "iat", "sub"]},
        )
        return int(claims["sub"])
    except (jwt.PyJWTError, ValueError, TypeError):
        return None
