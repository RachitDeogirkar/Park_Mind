from typing import TYPE_CHECKING, List, Optional

from sqlalchemy import Boolean, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.operations import (
        AdminAuditLog,
        Notification,
        SavedLocation,
        SearchEvent,
    )
    from app.models.parking_activity import ParkingReport, ParkingSession, VacancyClaim


class Role(TimestampMixin, Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    description: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    users: Mapped[List["User"]] = relationship(back_populates="role")


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"), nullable=False, index=True)
    firebase_uid: Mapped[Optional[str]] = mapped_column(
        String(128), unique=True, nullable=True, index=True
    )
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    vehicle_plate: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    preferred_vehicle: Mapped[str] = mapped_column(
        String(20), default="4-Wheeler", nullable=False
    )
    preferred_locality: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    role: Mapped["Role"] = relationship(back_populates="users")
    parking_sessions: Mapped[List["ParkingSession"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    parking_reports: Mapped[List["ParkingReport"]] = relationship(
        back_populates="reporter",
        foreign_keys="ParkingReport.user_id",
        cascade="all, delete-orphan",
    )
    reviewed_reports: Mapped[List["ParkingReport"]] = relationship(
        back_populates="reviewer",
        foreign_keys="ParkingReport.reviewed_by_user_id",
    )
    vacancy_claims: Mapped[List["VacancyClaim"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    notifications: Mapped[List["Notification"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    saved_locations: Mapped[List["SavedLocation"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    search_events: Mapped[List["SearchEvent"]] = relationship(back_populates="user")
    audit_logs: Mapped[List["AdminAuditLog"]] = relationship(back_populates="admin_user")
