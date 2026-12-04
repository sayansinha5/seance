"""Environment configuration, validated at startup.

Missing or invalid variables raise a ``pydantic.ValidationError`` whose message
names the offending variable (Req 8.3). ``LLM_API_KEY`` and ``MYSQL_PASSWORD``
are ``SecretStr`` so they are masked in ``repr``/``str``/``model_dump`` and must
never be logged, returned in API responses, or persisted (Req 8.4). Read them
only at the point of use via ``.get_secret_value()``.

The database URL and the size limits live in small base classes so that
Alembic (``alembic/env.py``) and the archive/upload code can read them without
requiring the LLM variables (see ``resolve_database_url`` and ``get_limits``).
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL

# backend/.env, found relative to this file so it loads from any working
# directory. Real environment variables still win over the file's values.
ENV_FILE = Path(__file__).resolve().parents[1] / ".env"

_ENV = SettingsConfigDict(
    env_file=ENV_FILE,
    env_file_encoding="utf-8",
    case_sensitive=True,
    extra="ignore",
)

DEFAULT_MAX_UPLOAD_MB = 10
DEFAULT_MAX_SOURCE_MB = 8


class LimitSettings(BaseSettings):
    """Project size limits (Req 1.2, 1.4). Needs no other variable."""

    model_config = _ENV

    # Compressed upload / repository archive cap, in MB.
    MAX_UPLOAD_MB: int = Field(default=DEFAULT_MAX_UPLOAD_MB, ge=1, le=100)
    # Uncompressed source cap, in MB.
    MAX_SOURCE_MB: int = Field(default=DEFAULT_MAX_SOURCE_MB, ge=1, le=100)

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_MB * 1024 * 1024

    @property
    def max_source_bytes(self) -> int:
        return self.MAX_SOURCE_MB * 1024 * 1024


class DatabaseSettings(BaseSettings):
    """MySQL connection. ``DATABASE_URL`` overrides the ``MYSQL_*`` parts."""

    model_config = _ENV

    DATABASE_URL: SecretStr | None = None
    MYSQL_HOST: str = Field(default="localhost", min_length=1)
    MYSQL_PORT: int = Field(default=3306, ge=1, le=65535)
    MYSQL_USER: str | None = None
    MYSQL_PASSWORD: SecretStr | None = None
    MYSQL_DATABASE: str | None = None

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def _blank_url_is_unset(cls, v):
        return None if isinstance(v, str) and not v.strip() else v

    @field_validator("MYSQL_HOST", "MYSQL_USER", "MYSQL_DATABASE", mode="before")
    @classmethod
    def _strip_parts(cls, v):
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return v

    @model_validator(mode="after")
    def _require_url_or_parts(self):
        if self.DATABASE_URL is None:
            missing = [
                name
                for name in ("MYSQL_USER", "MYSQL_PASSWORD", "MYSQL_DATABASE")
                if not getattr(self, name)
                or (name == "MYSQL_PASSWORD" and not self.MYSQL_PASSWORD.get_secret_value())
            ]
            if missing:
                raise ValueError(
                    "Set DATABASE_URL, or set all of MYSQL_USER, MYSQL_PASSWORD and "
                    f"MYSQL_DATABASE (missing: {', '.join(missing)})"
                )
        return self

    def database_url(self) -> str:
        """The SQLAlchemy URL including the password. Never log the result.

        Built from the parts with proper escaping, so passwords may contain
        any character (``@``, ``:``, ``/``, ``%``, ``#``...).
        """
        if self.DATABASE_URL is not None:
            return self.DATABASE_URL.get_secret_value().strip()
        url = URL.create(
            "mysql+pymysql",
            username=self.MYSQL_USER,
            password=self.MYSQL_PASSWORD.get_secret_value(),
            host=self.MYSQL_HOST,
            port=self.MYSQL_PORT,
            database=self.MYSQL_DATABASE,
        )
        return url.render_as_string(hide_password=False)


DEFAULT_AUTH_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7
AUTH_SECRET_MIN_LENGTH = 32


class AuthSettings(BaseSettings):
    """Account sessions (Req 13). ``AUTH_SECRET`` signs the auth cookie's JWT.

    ``AUTH_SECRET`` is required, but it lives in its own base class so that
    Alembic and the limit/database helpers do not need it. It is a
    ``SecretStr``: never log, return or persist it.
    """

    # Validation errors would otherwise echo the rejected value (input_value=...),
    # e.g. a too-short AUTH_SECRET. ``Settings`` inherits this setting.
    model_config = SettingsConfigDict(**_ENV, hide_input_in_errors=True)

    AUTH_SECRET: SecretStr
    # Token / cookie lifetime in minutes (5 minutes .. 30 days, default 7 days).
    AUTH_TOKEN_EXPIRE_MINUTES: int = Field(
        default=DEFAULT_AUTH_TOKEN_EXPIRE_MINUTES, ge=5, le=60 * 24 * 30
    )
    # Force the cookie's Secure flag on/off. Unset: Secure only for https requests.
    AUTH_COOKIE_SECURE: bool | None = None

    @field_validator("AUTH_COOKIE_SECURE", mode="before")
    @classmethod
    def _blank_secure_is_auto(cls, v):
        return None if isinstance(v, str) and not v.strip() else v

    @field_validator("AUTH_SECRET", mode="after")
    @classmethod
    def _secret_long_enough(cls, v: SecretStr) -> SecretStr:
        # The error text names the variable only; hide_input_in_errors keeps the value out.
        if len(v.get_secret_value()) < AUTH_SECRET_MIN_LENGTH:
            raise ValueError(
                f"AUTH_SECRET must be at least {AUTH_SECRET_MIN_LENGTH} characters"
            )
        return v


class Settings(DatabaseSettings, LimitSettings, AuthSettings):
    LLM_PROVIDER: Literal["anthropic", "openai", "gemini"]
    LLM_MODEL: str = Field(min_length=1)
    LLM_API_KEY: SecretStr

    SANDBOX_TIMEOUT_S: int = Field(default=10, gt=0)
    SANDBOX_MEM_MB: int = Field(default=256, gt=0)
    PBT_EXAMPLES: int = Field(default=100, ge=100, le=1000)

    @field_validator("LLM_PROVIDER", "LLM_MODEL", mode="before")
    @classmethod
    def _strip(cls, v):
        # Whitespace-only values count as missing/invalid.
        return v.strip() if isinstance(v, str) else v

    @field_validator("LLM_API_KEY", mode="after")
    @classmethod
    def _api_key_not_blank(cls, v: SecretStr) -> SecretStr:
        if not v.get_secret_value().strip():
            raise ValueError("LLM_API_KEY must not be empty")
        return v


@lru_cache
def get_settings() -> Settings:
    """Load and validate settings once. Call at app startup to fail fast."""
    return Settings()


def resolve_database_url() -> str:
    """Database URL for Alembic and scripts; needs no LLM variables."""
    return DatabaseSettings().database_url()


@lru_cache
def get_limits() -> LimitSettings:
    """Size limits only. Does not require the LLM or database variables."""
    return LimitSettings()
