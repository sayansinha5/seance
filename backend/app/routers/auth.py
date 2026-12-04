"""Accounts: register, login, logout, me (Req 13).

The signed-in user owns summons (Req 14); the gate lives in
``summons.current_user``.
"""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..models import User
from ..schemas import ApiError, LoginIn, RegisterIn, UserOut
from ..utils import auth
from ..utils.ratelimit import SlidingWindowLimiter
from .summons import get_db, user_from_cookie

logger = logging.getLogger("seance")

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Login throttling counts FAILED attempts only (Req 13.9).
LOGIN_PAIR_LIMIT = 10  # per client IP + email
LOGIN_IP_LIMIT = 30  # per client IP, across all emails
LOGIN_WINDOW_S = 15 * 60.0
REGISTER_LIMIT = 10  # registration attempts per client IP
REGISTER_WINDOW_S = 3600.0

_NO_STORE = "no-store"


# ---------------------------------------------------------------- helpers
def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _limiter(request: Request, attr: str, limit: int, window_s: float) -> SlidingWindowLimiter:
    """Per-app limiter stored on ``app.state.<attr>``, created on first use."""
    limiter = getattr(request.app.state, attr, None)
    if limiter is None:
        limiter = SlidingWindowLimiter(limit=limit, window_s=window_s)
        setattr(request.app.state, attr, limiter)
    return limiter


def _client_ip(request: Request) -> str:
    # X-Forwarded-For is client-controlled, so it is not trusted for throttling.
    return request.client.host if request.client else "unknown"


def _too_many(message: str, retry_after: int) -> ApiError:
    return ApiError(429, "rate_limited", message, headers={"Retry-After": str(retry_after)})


def _cookie_secure(request: Request, settings: Settings) -> bool:
    if settings.AUTH_COOKIE_SECURE is not None:
        return settings.AUTH_COOKIE_SECURE
    proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    return (proto or request.url.scheme) == "https"


def _set_auth_cookie(response: Response, request: Request, settings: Settings, user: User) -> None:
    minutes = settings.AUTH_TOKEN_EXPIRE_MINUTES
    token = auth.create_token(user.id, settings.AUTH_SECRET.get_secret_value(), minutes)
    response.set_cookie(
        auth.COOKIE_NAME,
        token,
        max_age=minutes * 60,
        path="/",
        httponly=True,
        samesite="lax",
        secure=_cookie_secure(request, settings),
    )
    response.headers["Cache-Control"] = _NO_STORE


def _email_key(email: str) -> str:
    return hashlib.sha256(email.encode("utf-8")).hexdigest()[:32]


# -------------------------------------------------------------- endpoints
@router.post("/register", response_model=UserOut, status_code=201)
def register(
    body: RegisterIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    retry = _limiter(request, "register_limiter", REGISTER_LIMIT, REGISTER_WINDOW_S).acquire(
        _client_ip(request)
    )
    if retry is not None:
        raise _too_many("Too many sign-up attempts. Try again later.", retry)

    taken = ApiError(409, "email_taken", "An account with this email already exists.")
    if db.scalar(select(User.id).where(User.email == body.email)) is not None:
        raise taken
    now = _now()
    user = User(
        first_name=body.first_name,
        last_name=body.last_name,
        email=body.email,
        password_hash=auth.hash_password(body.password),
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:  # lost a race with a concurrent registration
        db.rollback()
        raise taken
    _set_auth_cookie(response, request, settings, user)
    return user


@router.post("/login", response_model=UserOut)
def login(
    body: LoginIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    ip = _client_ip(request)
    pair_key = f"{ip}|{_email_key(body.email)}"
    pair = _limiter(request, "login_pair_limiter", LOGIN_PAIR_LIMIT, LOGIN_WINDOW_S)
    per_ip = _limiter(request, "login_ip_limiter", LOGIN_IP_LIMIT, LOGIN_WINDOW_S)
    waits = [w for w in (pair.retry_after(pair_key), per_ip.retry_after(ip)) if w is not None]
    if waits:
        raise _too_many("Too many login attempts. Try again later.", max(waits))

    user = db.scalar(select(User).where(User.email == body.email))
    # Same work for unknown emails (dummy hash) so timing does not reveal them.
    ok = auth.verify_password(body.password, user.password_hash if user else None)
    if not ok or user is None:
        pair.record(pair_key)
        per_ip.record(ip)
        raise ApiError(401, "invalid_credentials", "Incorrect email or password.")

    pair.reset(pair_key)
    if auth.needs_rehash(user.password_hash):
        user.password_hash = auth.hash_password(body.password)
        user.updated_at = _now()
        db.commit()
    _set_auth_cookie(response, request, settings, user)
    return user


@router.post("/logout", status_code=204)
def logout(request: Request, settings: Settings = Depends(get_settings)) -> Response:
    response = Response(status_code=204)
    response.delete_cookie(
        auth.COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
        secure=_cookie_secure(request, settings),
    )
    response.headers["Cache-Control"] = _NO_STORE
    return response


@router.get("/me", response_model=UserOut)
def me(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    response.headers["Cache-Control"] = _NO_STORE
    user = user_from_cookie(request, db, settings)
    if user is None:
        raise ApiError(401, "unauthenticated", "Not signed in.", headers={"Cache-Control": _NO_STORE})
    return user
