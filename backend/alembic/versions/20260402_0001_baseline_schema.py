"""Baseline schema managed by Alembic

Revision ID: 20260402_0001
Revises:
Create Date: 2026-04-02 13:30:00
"""

from alembic import op
from app.models import models

# revision identifiers, used by Alembic.
revision = "20260402_0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    models.Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    # Keep downgrade intentionally non-destructive for baseline migration.
    pass
