"""Add session expiry grace period and zone status_reason

Revision ID: 0002_session_expiry_and_status
Revises: 0001_initial_schema
Create Date: 2026-12-15
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_session_expiry_and_status"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "parking_zones",
        sa.Column("status_reason", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "parking_sessions",
        sa.Column(
            "expected_duration_minutes",
            sa.Integer(),
            nullable=False,
            server_default="60",
        ),
    )
    op.add_column(
        "parking_sessions",
        sa.Column("expected_end_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "parking_sessions",
        sa.Column("grace_ends_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("parking_sessions", "grace_ends_at")
    op.drop_column("parking_sessions", "expected_end_at")
    op.drop_column("parking_sessions", "expected_duration_minutes")
    op.drop_column("parking_zones", "status_reason")

