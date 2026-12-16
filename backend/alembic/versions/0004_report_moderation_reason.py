"""Add moderation_reason to parking_reports

Revision ID: 0004_report_moderation_reason
Revises: 0003_exit_signal_network
Create Date: 2026-12-16
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_report_moderation_reason"
down_revision: Union[str, None] = "0003_exit_signal_network"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "parking_reports",
        sa.Column("moderation_reason", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("parking_reports", "moderation_reason")
