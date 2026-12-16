"""Add Exit Signal Network fields and vacancy_claim_interests table

Revision ID: 0003_exit_signal_network
Revises: 0002_session_expiry_and_status
Create Date: 2026-12-16
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_exit_signal_network"
down_revision: Union[str, None] = "0002_session_expiry_and_status"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "vacancy_claims",
        sa.Column(
            "estimated_window_minutes",
            sa.Integer(),
            nullable=False,
            server_default="10",
        ),
    )
    op.add_column(
        "vacancy_claims",
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "vacancy_claims",
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "vacancy_claim_interests",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("claim_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["claim_id"], ["vacancy_claims.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("claim_id", "user_id", name="uq_vacancy_interest_claim_user"),
    )
    op.create_index(
        op.f("ix_vacancy_claim_interests_claim_id"),
        "vacancy_claim_interests",
        ["claim_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_vacancy_claim_interests_user_id"),
        "vacancy_claim_interests",
        ["user_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_table("vacancy_claim_interests")
    op.drop_column("vacancy_claims", "confirmed_at")
    op.drop_column("vacancy_claims", "cancelled_at")
    op.drop_column("vacancy_claims", "estimated_window_minutes")
