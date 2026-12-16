from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, List, Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, utc_now

if TYPE_CHECKING:
    from app.models.parking_zone import ParkingZone
    from app.models.user import User


class ParkingSession(TimestampMixin, Base):
    __tablename__ = "parking_sessions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    zone_id: Mapped[int] = mapped_column(
        ForeignKey("parking_zones.id", ondelete="CASCADE"), nullable=False, index=True
    )
    vehicle_number: Mapped[str] = mapped_column(String(40), nullable=False)
    vehicle_type: Mapped[str] = mapped_column(String(20), default="4-Wheeler", nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), default="active", nullable=False, index=True
    )  # active | grace_period | leaving | completed | expired | cancelled
    expected_duration_minutes: Mapped[int] = mapped_column(
        Integer, default=60, nullable=False
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    expected_end_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    grace_ends_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    estimated_cost_inr: Mapped[Decimal] = mapped_column(
        Numeric(8, 2), default=Decimal("0.00"), nullable=False
    )
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    user: Mapped["User"] = relationship(back_populates="parking_sessions")
    zone: Mapped["ParkingZone"] = relationship(back_populates="sessions")


class ParkingReport(TimestampMixin, Base):
    __tablename__ = "parking_reports"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    zone_id: Mapped[int] = mapped_column(
        ForeignKey("parking_zones.id", ondelete="CASCADE"), nullable=False, index=True
    )
    report_type: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    reported_free_spaces: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    latitude: Mapped[Optional[Decimal]] = mapped_column(Numeric(9, 6), nullable=True)
    longitude: Mapped[Optional[Decimal]] = mapped_column(Numeric(9, 6), nullable=True)
    notes: Mapped[str] = mapped_column(Text, nullable=False)
    moderation_status: Mapped[str] = mapped_column(
        String(20), default="pending", nullable=False, index=True
    )
    moderation_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewed_by_user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    reporter: Mapped["User"] = relationship(
        back_populates="parking_reports", foreign_keys=[user_id]
    )
    reviewer: Mapped[Optional["User"]] = relationship(
        back_populates="reviewed_reports", foreign_keys=[reviewed_by_user_id]
    )
    zone: Mapped["ParkingZone"] = relationship(back_populates="reports")


class VacancyClaim(TimestampMixin, Base):
    __tablename__ = "vacancy_claims"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    zone_id: Mapped[int] = mapped_column(
        ForeignKey("parking_zones.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    claim_type: Mapped[str] = mapped_column(
        String(30), default="leaving_now", nullable=False
    )
    estimated_window_minutes: Mapped[int] = mapped_column(
        Integer, default=10, nullable=False
    )
    expected_vacate_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    vehicle_type: Mapped[str] = mapped_column(String(20), default="4-Wheeler", nullable=False)
    status: Mapped[str] = mapped_column(
        String(30), default="active", nullable=False, index=True
    )  # active | confirmed_vacated | cancelled | expired
    cancelled_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    confirmed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    zone: Mapped["ParkingZone"] = relationship(back_populates="vacancy_claims")
    user: Mapped["User"] = relationship(back_populates="vacancy_claims")
    interests: Mapped[List["VacancyClaimInterest"]] = relationship(
        back_populates="claim", cascade="all, delete-orphan"
    )


class VacancyClaimInterest(Base):
    __tablename__ = "vacancy_claim_interests"
    __table_args__ = (
        UniqueConstraint("claim_id", "user_id", name="uq_vacancy_interest_claim_user"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("vacancy_claims.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    claim: Mapped["VacancyClaim"] = relationship(back_populates="interests")
    user: Mapped["User"] = relationship()
