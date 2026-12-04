"""summons.user_id: summons are owned by accounts (Req 14)

Existing anonymous rows keep ``user_id`` NULL. They are orphaned legacy rows:
the API never returns them to anyone, and nothing is deleted here. ``session_id``
is kept (old rows need it) but is no longer used for authorization.

Revision ID: 0003
Revises: 0002
Create Date: 2025-01-03 00:00:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("summons", sa.Column("user_id", sa.BigInteger(), nullable=True))
    # Index first so MySQL uses it for the FK instead of adding a redundant one.
    op.create_index("ix_summons_user_created", "summons", ["user_id", "created_at"])
    op.create_foreign_key(
        "fk_summons_user_id_users", "summons", "users", ["user_id"], ["id"], ondelete="CASCADE"
    )


def downgrade() -> None:
    op.drop_constraint("fk_summons_user_id_users", "summons", type_="foreignkey")
    op.drop_index("ix_summons_user_created", table_name="summons")
    op.drop_column("summons", "user_id")
