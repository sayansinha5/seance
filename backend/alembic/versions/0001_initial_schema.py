"""initial schema

Revision ID: 0001
Revises:
Create Date: 2025-01-01 00:00:00
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql

revision = "0001"
down_revision = None
# "main" is the schema branch the backend applies on start (main@head). The
# optional "demo" branch (demo users) is applied only on request.
branch_labels = ("main",)
depends_on = None

MEDIUMTEXT = sa.Text().with_variant(mysql.MEDIUMTEXT(), "mysql")


def upgrade() -> None:
    op.create_table(
        "summons",
        sa.Column("id", sa.CHAR(36), primary_key=True),
        sa.Column("session_id", sa.String(64), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("source_kind", sa.Enum("github", "upload", "demo", name="source_kind"), nullable=False),
        sa.Column("source_ref", sa.String(1024)),
        sa.Column("legacy_type", sa.Enum("python2", "jquery", name="legacy_type"), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "summoned", "autopsy", "autopsy_complete", "resurrecting",
                "verifying", "resurrected", "failed", name="status",
            ),
            nullable=False,
        ),
        sa.Column("failure_reason", sa.Text()),
        sa.Column("equivalence_score", sa.Numeric(5, 4)),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_summons_session_created", "summons", ["session_id", "created_at"])

    fk = lambda: sa.ForeignKey("summons.id", ondelete="CASCADE")  # noqa: E731

    op.create_table(
        "source_files",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("summon_id", sa.CHAR(36), fk(), nullable=False),
        sa.Column("path", sa.String(1024), nullable=False),
        sa.Column("content", MEDIUMTEXT, nullable=False),
    )
    op.create_table(
        "behavior_specs",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("summon_id", sa.CHAR(36), fk(), nullable=False, unique=True),
        sa.Column("spec_json", sa.JSON(), nullable=False),
        sa.Column("approved", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "generated_files",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("summon_id", sa.CHAR(36), fk(), nullable=False),
        sa.Column("path", sa.String(1024), nullable=False),
        sa.Column("content", MEDIUMTEXT, nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False, server_default="1"),
    )
    op.create_table(
        "verification_results",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("summon_id", sa.CHAR(36), fk(), nullable=False),
        sa.Column("unit_name", sa.String(255), nullable=False),
        sa.Column(
            "outcome",
            sa.Enum("equivalent", "repaired", "diverged", "skipped", name="outcome"),
            nullable=False,
        ),
        sa.Column("examples_run", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("skip_reason", sa.String(512)),
    )
    op.create_table(
        "counterexamples",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column(
            "result_id", sa.BigInteger(),
            sa.ForeignKey("verification_results.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("input_json", sa.JSON(), nullable=False),
        sa.Column("legacy_output", sa.JSON()),
        sa.Column("modern_output", sa.JSON()),
        sa.Column("repaired", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "reports",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("summon_id", sa.CHAR(36), fk(), nullable=False, unique=True),
        sa.Column("slug", sa.String(16), nullable=False, unique=True),
        sa.Column("markdown", MEDIUMTEXT, nullable=False),
        sa.Column("data_json", sa.JSON(), nullable=False),
    )
    op.create_table(
        "events",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("summon_id", sa.CHAR(36), fk(), nullable=False),
        sa.Column("stage", sa.String(32), nullable=False),
        sa.Column("level", sa.Enum("info", "warn", "error", name="level"), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("progress", sa.SmallInteger()),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_events_summon_id_id", "events", ["summon_id", "id"])


def downgrade() -> None:
    for table in (
        "events", "reports", "counterexamples", "verification_results",
        "generated_files", "behavior_specs", "source_files", "summons",
    ):
        op.drop_table(table)
