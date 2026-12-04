"""SQLAlchemy models mirroring the MySQL schema in specs_list/design.md."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Optional

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CHAR,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
)
from sqlalchemy.dialects.mysql import MEDIUMTEXT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

MediumText = Text().with_variant(MEDIUMTEXT(), "mysql")
PkBigInt = BigInteger().with_variant(Integer, "sqlite")

SOURCE_KINDS = ("github", "upload", "demo")
LEGACY_TYPES = ("python2", "jquery")
STATUSES = (
    "summoned",
    "autopsy",
    "autopsy_complete",
    "resurrecting",
    "verifying",
    "resurrected",
    "failed",
)
OUTCOMES = ("equivalent", "repaired", "diverged", "skipped")
LEVELS = ("info", "warn", "error")


class User(Base):
    """Account (Req 13). Owns summons through ``summons.user_id`` (Req 14)."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(PkBigInt, primary_key=True, autoincrement=True)
    first_name: Mapped[str] = mapped_column(String(50), nullable=False)
    last_name: Mapped[str] = mapped_column(String(50), nullable=False)
    # Stored lowercased/trimmed; the unique index makes the check case-insensitive.
    email: Mapped[str] = mapped_column(String(254), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    def __repr__(self) -> str:  # never include the hash
        return f"User(id={self.id!r})"


def _fk_summon() -> Mapped[str]:
    return mapped_column(
        CHAR(36), ForeignKey("summons.id", ondelete="CASCADE"), nullable=False
    )


class Summon(Base):
    __tablename__ = "summons"
    __table_args__ = (
        Index("ix_summons_session_created", "session_id", "created_at"),
        Index("ix_summons_user_created", "user_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True)
    # Owner (Req 14). Always set for new rows. Nullable only so legacy anonymous
    # rows survive the migration; NULL-owner rows are never returned to anyone.
    user_id: Mapped[Optional[int]] = mapped_column(
        PkBigInt, ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    # Legacy anonymous-session column; no longer used for authorization.
    session_id: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    source_kind: Mapped[str] = mapped_column(
        Enum(*SOURCE_KINDS, name="source_kind"), nullable=False
    )
    source_ref: Mapped[Optional[str]] = mapped_column(String(1024))
    legacy_type: Mapped[str] = mapped_column(
        Enum(*LEGACY_TYPES, name="legacy_type"), nullable=False
    )
    status: Mapped[str] = mapped_column(Enum(*STATUSES, name="status"), nullable=False)
    failure_reason: Mapped[Optional[str]] = mapped_column(Text)
    equivalence_score: Mapped[Optional[Decimal]] = mapped_column(Numeric(5, 4))
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    source_files: Mapped[list[SourceFile]] = relationship(
        back_populates="summon", cascade="all, delete-orphan", passive_deletes=True
    )
    behavior_spec: Mapped[Optional[BehaviorSpecRow]] = relationship(
        back_populates="summon",
        uselist=False,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    generated_files: Mapped[list[GeneratedFile]] = relationship(
        back_populates="summon", cascade="all, delete-orphan", passive_deletes=True
    )
    verification_results: Mapped[list[VerificationResult]] = relationship(
        back_populates="summon", cascade="all, delete-orphan", passive_deletes=True
    )
    report: Mapped[Optional[Report]] = relationship(
        back_populates="summon",
        uselist=False,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    events: Mapped[list[Event]] = relationship(
        back_populates="summon", cascade="all, delete-orphan", passive_deletes=True
    )


class SourceFile(Base):
    __tablename__ = "source_files"

    id: Mapped[int] = mapped_column(PkBigInt, primary_key=True, autoincrement=True)
    summon_id: Mapped[str] = _fk_summon()
    path: Mapped[str] = mapped_column(String(1024), nullable=False)
    content: Mapped[str] = mapped_column(MediumText, nullable=False)

    summon: Mapped[Summon] = relationship(back_populates="source_files")


class BehaviorSpecRow(Base):
    __tablename__ = "behavior_specs"

    id: Mapped[int] = mapped_column(PkBigInt, primary_key=True, autoincrement=True)
    summon_id: Mapped[str] = mapped_column(
        CHAR(36),
        ForeignKey("summons.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    spec_json: Mapped[Any] = mapped_column(JSON, nullable=False)
    approved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    summon: Mapped[Summon] = relationship(back_populates="behavior_spec")


class GeneratedFile(Base):
    __tablename__ = "generated_files"

    id: Mapped[int] = mapped_column(PkBigInt, primary_key=True, autoincrement=True)
    summon_id: Mapped[str] = _fk_summon()
    path: Mapped[str] = mapped_column(String(1024), nullable=False)
    content: Mapped[str] = mapped_column(MediumText, nullable=False)
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    summon: Mapped[Summon] = relationship(back_populates="generated_files")


class VerificationResult(Base):
    __tablename__ = "verification_results"

    id: Mapped[int] = mapped_column(PkBigInt, primary_key=True, autoincrement=True)
    summon_id: Mapped[str] = _fk_summon()
    unit_name: Mapped[str] = mapped_column(String(255), nullable=False)
    outcome: Mapped[str] = mapped_column(Enum(*OUTCOMES, name="outcome"), nullable=False)
    examples_run: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    skip_reason: Mapped[Optional[str]] = mapped_column(String(512))

    summon: Mapped[Summon] = relationship(back_populates="verification_results")
    counterexamples: Mapped[list[Counterexample]] = relationship(
        back_populates="result", cascade="all, delete-orphan", passive_deletes=True
    )


class Counterexample(Base):
    __tablename__ = "counterexamples"

    id: Mapped[int] = mapped_column(PkBigInt, primary_key=True, autoincrement=True)
    result_id: Mapped[int] = mapped_column(
        PkBigInt,
        ForeignKey("verification_results.id", ondelete="CASCADE"),
        nullable=False,
    )
    input_json: Mapped[Any] = mapped_column(JSON, nullable=False)
    legacy_output: Mapped[Optional[Any]] = mapped_column(JSON)
    modern_output: Mapped[Optional[Any]] = mapped_column(JSON)
    repaired: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    result: Mapped[VerificationResult] = relationship(back_populates="counterexamples")


class Report(Base):
    __tablename__ = "reports"

    id: Mapped[int] = mapped_column(PkBigInt, primary_key=True, autoincrement=True)
    summon_id: Mapped[str] = mapped_column(
        CHAR(36),
        ForeignKey("summons.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    slug: Mapped[str] = mapped_column(String(16), nullable=False, unique=True)
    markdown: Mapped[str] = mapped_column(MediumText, nullable=False)
    data_json: Mapped[Any] = mapped_column(JSON, nullable=False)

    summon: Mapped[Summon] = relationship(back_populates="report")


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (Index("ix_events_summon_id_id", "summon_id", "id"),)

    id: Mapped[int] = mapped_column(PkBigInt, primary_key=True, autoincrement=True)
    summon_id: Mapped[str] = _fk_summon()
    stage: Mapped[str] = mapped_column(String(32), nullable=False)
    level: Mapped[str] = mapped_column(Enum(*LEVELS, name="level"), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    progress: Mapped[Optional[int]] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    summon: Mapped[Summon] = relationship(back_populates="events")
