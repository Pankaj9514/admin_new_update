"""Make users.email unique per tenant instead of globally unique.

Revision ID: 20260408_0002
Revises: 20260402_0001
Create Date: 2026-04-08 14:20:00
"""

from alembic import op


# revision identifiers, used by Alembic.
revision = "20260408_0002"
down_revision = "20260402_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Previous schema had a globally-unique users.email index (`ix_users_email`).
    op.execute("DROP INDEX IF EXISTS ix_users_email")
    op.execute("ALTER TABLE users DROP CONSTRAINT IF EXISTS ux_users_tenant_email")
    op.execute("ALTER TABLE users ADD CONSTRAINT ux_users_tenant_email UNIQUE (tenant_id, email)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_users_email ON users (email)")


def downgrade() -> None:
    op.execute("ALTER TABLE users DROP CONSTRAINT IF EXISTS ux_users_tenant_email")
    op.execute("DROP INDEX IF EXISTS ix_users_email")
    op.execute("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email)")

