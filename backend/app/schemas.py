"""API schemas and the structured error type (`{code, message}`)."""

from __future__ import annotations

import unicodedata
from datetime import datetime, timezone
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_serializer, field_validator


class ApiError(Exception):
    """Raised by routers; rendered as ``{"code", "message"}`` with ``status_code``."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        headers: dict[str, str] | None = None,
    ):
        super().__init__(message)
        self.headers = headers
        self.status_code = status_code
        self.code = code
        self.message = message


class SummonCreate(BaseModel):
    """JSON body for ``POST /api/summons`` (exactly one source field)."""

    model_config = ConfigDict(extra="forbid")

    github_url: Optional[str] = Field(default=None, max_length=2048)
    demo_id: Optional[str] = Field(default=None, max_length=64)


class _UtcModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @staticmethod
    def _utc(v: datetime) -> str:
        if v.tzinfo is None:
            v = v.replace(tzinfo=timezone.utc)
        return v.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


class SummonOut(_UtcModel):
    id: str
    name: str
    source_kind: Literal["github", "upload", "demo"]
    source_ref: Optional[str] = None
    legacy_type: Literal["python2", "jquery"]
    status: str
    failure_reason: Optional[str] = None
    equivalence_score: Optional[float] = None
    created_at: datetime
    updated_at: datetime
    report_slug: Optional[str] = None

    @field_serializer("created_at", "updated_at")
    def _ser_dt(self, v: datetime) -> str:
        return self._utc(v)


class FileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    path: str
    content: str


class GeneratedFileOut(FileOut):
    revision: int


class CounterexampleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    input_json: Any
    legacy_output: Any = None
    modern_output: Any = None
    repaired: bool


class VerificationResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    unit_name: str
    outcome: str
    examples_run: int
    skip_reason: Optional[str] = None
    counterexamples: list[CounterexampleOut] = []


class SpecOut(BaseModel):
    spec: Any
    approved: bool


class SummonDetail(SummonOut):
    spec: Optional[SpecOut] = None
    source_files: list[FileOut] = []
    generated_files: list[GeneratedFileOut] = []
    verification_results: list[VerificationResultOut] = []


# ---------------------------------------------------------------- accounts
NAME_MAX = 50
EMAIL_MAX = 254
PASSWORD_MIN = 8
PASSWORD_MAX = 128


def _clean_name(v: str) -> str:
    if not isinstance(v, str):
        raise ValueError("must be text")
    v = v.strip()
    if not 1 <= len(v) <= NAME_MAX:
        raise ValueError(f"must be 1 to {NAME_MAX} characters")
    # Control, surrogate, and line/paragraph separator characters are rejected.
    if any(unicodedata.category(c) in ("Cc", "Cs", "Zl", "Zp") for c in v):
        raise ValueError("must not contain control characters")
    return v


def normalize_email(v: str) -> str:
    return v.strip().lower()


class RegisterIn(BaseModel):
    first_name: str
    last_name: str
    email: EmailStr
    password: str

    @field_validator("first_name", "last_name", mode="before")
    @classmethod
    def _names(cls, v):
        return _clean_name(v)

    @field_validator("email", mode="before")
    @classmethod
    def _email_pre(cls, v):
        if isinstance(v, str):
            v = v.strip()
            if len(v) > EMAIL_MAX:
                raise ValueError(f"must be at most {EMAIL_MAX} characters")
        return v

    @field_validator("email", mode="after")
    @classmethod
    def _email_post(cls, v: str) -> str:
        return normalize_email(v)

    @field_validator("password", mode="before")
    @classmethod
    def _password(cls, v):
        if not isinstance(v, str):
            raise ValueError("must be text")
        if not PASSWORD_MIN <= len(v) <= PASSWORD_MAX:
            raise ValueError(f"must be {PASSWORD_MIN} to {PASSWORD_MAX} characters")
        if not v.strip():
            raise ValueError("must not be only whitespace")
        return v


class LoginIn(BaseModel):
    """Deliberately lenient: bad credentials are always a generic 401."""

    email: str = Field(max_length=EMAIL_MAX)
    password: str = Field(min_length=1, max_length=PASSWORD_MAX)

    @field_validator("email", mode="after")
    @classmethod
    def _email_norm(cls, v: str) -> str:
        return normalize_email(v)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    first_name: str
    last_name: str
    email: str


class DemoCorpseOut(BaseModel):
    id: str
    name: str
    description: str = ""
    legacy_type: Optional[Literal["python2", "jquery"]] = None
