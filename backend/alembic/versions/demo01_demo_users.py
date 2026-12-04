"""demo users: two sign-in accounts for trying out Séance (optional)

This revision is on its own ``demo`` branch, so the backend's automatic
``alembic upgrade main@head`` never applies it. Run it on purpose:

    docker compose exec backend alembic upgrade demo@head

Remove the accounts again (this also deletes their summons):

    docker compose exec backend alembic downgrade demo@base

The passwords are public (they are in the README). Use these accounts only on
local or demo installations, never on a public server.

Revision ID: demo01
Revises:
Depends on: 0003
Create Date: 2025-01-04 00:00:00
"""
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa

revision = "demo01"
down_revision = None
branch_labels = ("demo",)
depends_on = "0003"

DEMO_USERS = (
    {"first_name": "Ada", "last_name": "Lovelace", "email": "ada@example.com", "password": "Seance-Demo-1"},
    {"first_name": "Alan", "last_name": "Turing", "email": "alan@example.com", "password": "Seance-Demo-2"},
)

users = sa.table(
    "users",
    sa.column("id", sa.BigInteger()),
    sa.column("first_name", sa.String(50)),
    sa.column("last_name", sa.String(50)),
    sa.column("email", sa.String(254)),
    sa.column("password_hash", sa.String(255)),
    sa.column("created_at", sa.DateTime()),
    sa.column("updated_at", sa.DateTime()),
)


def upgrade() -> None:
    from app.utils.auth import hash_password  # same argon2id hashing as registration

    bind = op.get_bind()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    for u in DEMO_USERS:
        exists = bind.execute(sa.select(users.c.id).where(users.c.email == u["email"])).first()
        if exists:  # already registered (or seeded before): leave it untouched
            continue
        bind.execute(
            users.insert().values(
                first_name=u["first_name"],
                last_name=u["last_name"],
                email=u["email"],
                password_hash=hash_password(u["password"]),
                created_at=now,
                updated_at=now,
            )
        )


def downgrade() -> None:
    # ON DELETE CASCADE also removes the summons these accounts created.
    op.get_bind().execute(
        users.delete().where(users.c.email.in_([u["email"] for u in DEMO_USERS]))
    )
