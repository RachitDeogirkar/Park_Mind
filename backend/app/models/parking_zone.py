from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any, List, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, utc_now

if TYPE_CHECKING:
    from app.models.operations import (
        ParkingRestriction,
        PredictionRecord,
        SavedLocation,
    )
    from app.models.parking_activity import ParkingReport, ParkingSession, VacancyClaim


class ParkingZone(TimestampMixin, Base):
    __tablename__ = "parking_zones"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    zone_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    zone_name: Mapped[str] = mapped_column(String(180), nullable=False, index=True)
    locality: Mapped[str] = mapped_column(String(100), nullable=False, index=True)

    latitude: Mapped[Decimal] = mapped_column(Numeric(9, 6), nullable=False)
    longitude: Mapped[Decimal] = mapped_column(Numeric(9, 6), nullable=False)
    zone_geometry: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    safe_entrance_lat: Mapped[Optional[Decimal]] = mapped_column(Numeric(9, 6), nullable=True)
    safe_entrance_lng: Mapped[Optional[Decimal]] = mapped_column(Numeric(9, 6), nullable=True)

    zone_type: Mapped[str] = mapped_column(String(60), default="Off-Street Lot", nullable=False)
    vehicle_type: Mapped[str] = mapped_column(String(30), default="both", nullable=False)

    estimated_capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    estimated_free_spaces: Mapped[int] = mapped_column(Integer, nullable=False)
    parking_status: Mapped[str] = mapped_column(
        String(30), default="available", nullable=False, index=True
    )  # available | occupied | vacating_soon | unknown | restricted
    status_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Every simulated demo record MUST remain explicitly marked SIMULATED
    legal_verification_status: Mapped[str] = mapped_column(
        String(40), default="SIMULATED", nullable=False, index=True
    )
    permitted_hours: Mapped[str] = mapped_column(
        String(120), default="07:00 - 22:00 (SIMULATED)", nullable=False
    )
    last_updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    verification_source: Mapped[str] = mapped_column(
        String(120), default="SIMULATED_DEMO", nullable=False
    )
    data_confidence: Mapped[float] = mapped_column(Float, default=0.8, nullable=False)

    hourly_rate_inr: Mapped[Decimal] = mapped_column(
        Numeric(8, 2), default=Decimal("20.00"), nullable=False
    )
    amenities: Mapped[Optional[list[str]]] = mapped_column(JSON, nullable=True)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by_user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )

    capacity_record: Mapped[Optional["ParkingZoneCapacity"]] = relationship(
        back_populates="zone", uselist=False, cascade="all, delete-orphan"
    )
    sessions: Mapped[List["ParkingSession"]] = relationship(
        back_populates="zone", cascade="all, delete-orphan"
    )
    reports: Mapped[List["ParkingReport"]] = relationship(
        back_populates="zone", cascade="all, delete-orphan"
    )
    vacancy_claims: Mapped[List["VacancyClaim"]] = relationship(
        back_populates="zone", cascade="all, delete-orphan"
    )
    restrictions: Mapped[List["ParkingRestriction"]] = relationship(
        back_populates="zone", cascade="all, delete-orphan"
    )
    predictions: Mapped[List["PredictionRecord"]] = relationship(
        back_populates="zone", cascade="all, delete-orphan"
    )
    saved_by: Mapped[List["SavedLocation"]] = relationship(back_populates="zone")


class ParkingZoneCapacity(TimestampMixin, Base):
    __tablename__ = "parking_zone_capacity"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    zone_id: Mapped[int] = mapped_column(
        ForeignKey("parking_zones.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    total_capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    free_spaces: Mapped[int] = mapped_column(Integer, nullable=False)
    two_wheeler_capacity: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    two_wheeler_free: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    four_wheeler_capacity: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    four_wheeler_free: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    occupancy_rate: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    zone: Mapped["ParkingZone"] = relationship(back_populates="capacity_record")
