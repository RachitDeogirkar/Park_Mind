from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, Field


class SessionStartRequest(BaseModel):
    zone_id: int
    vehicle_number: Optional[str] = Field(default=None, max_length=40)
    vehicle_type: Literal["2-Wheeler", "4-Wheeler"] = "4-Wheeler"
    expected_duration_minutes: int = Field(default=60, ge=5, le=1440)


class SessionExtendRequest(BaseModel):
    additional_minutes: int = Field(ge=5, le=720)


class SessionOut(BaseModel):
    id: int
    user_id: int
    zone_id: int
    zone_name: str
    locality: str
    vehicle_number: str
    vehicle_type: str
    status: str
    expected_duration_minutes: int
    started_at: datetime
    expected_end_at: datetime
    grace_ends_at: datetime
    ended_at: Optional[datetime] = None
    duration_minutes: int
    estimated_cost_inr: float
    is_simulated: bool

    model_config = {"from_attributes": True}


class ReportCreate(BaseModel):
    zone_id: int
    report_type: Literal[
        "available",
        "availability_update",
        "occupied",
        "full_lot",
        "vacating_soon",
        "incorrect_info",
        "blocked_access",
        "unverified_zone",
    ]
    reported_free_spaces: Optional[int] = Field(default=None, ge=0, le=5000)
    latitude: Optional[Decimal] = Field(default=None, ge=-90, le=90)
    longitude: Optional[Decimal] = Field(default=None, ge=-180, le=180)
    notes: str = Field(min_length=2, max_length=1000)


class ReportReviewRequest(BaseModel):
    decision: Literal["verified", "rejected"]
    moderation_reason: Optional[str] = Field(default=None, max_length=500)


class ReportOut(BaseModel):
    id: int
    user_id: int
    zone_id: int
    zone_name: str
    locality: str
    reporter_name: str
    report_type: str
    reported_free_spaces: Optional[int] = None
    notes: str
    moderation_status: str
    moderation_reason: Optional[str] = None
    has_conflict: bool = False
    is_simulated: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class VacancyClaimCreate(BaseModel):
    zone_id: int
    claim_type: Literal["leaving_now", "vacating_in_5m", "vacating_in_10m"] = "leaving_now"
    estimated_window_minutes: int = Field(default=10, ge=1, le=60)
    vehicle_type: Literal["2-Wheeler", "4-Wheeler"] = "4-Wheeler"


class VacancyClaimOut(BaseModel):
    id: int
    zone_id: int
    zone_name: str
    locality: str
    user_id: int
    reporter_name: str
    claim_type: str
    estimated_window_minutes: int
    expected_vacate_at: datetime
    vehicle_type: str
    status: str
    interested_count: int = 0
    user_has_interest: bool = False
    disclaimer: str = (
        "Potential vacancy signal only — not a guaranteed parking reservation."
    )
    is_simulated: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class SavedLocationCreate(BaseModel):
    zone_id: Optional[int] = None
    label: str = Field(min_length=2, max_length=180)
    locality: str = Field(min_length=2, max_length=100)
    latitude: Decimal = Field(ge=-90, le=90)
    longitude: Decimal = Field(ge=-180, le=180)
    notes: Optional[str] = Field(default=None, max_length=255)


class SavedLocationOut(BaseModel):
    id: int
    user_id: int
    zone_id: Optional[int] = None
    label: str
    locality: str
    latitude: float
    longitude: float
    notes: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class NotificationOut(BaseModel):
    id: int
    title: str
    message: str
    category: str
    is_read: bool
    is_simulated: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class EmergencyResourceOut(BaseModel):
    id: int
    title: str
    category: str
    locality: Optional[str] = None
    contact_placeholder: str
    status: str
    instructions: str
    is_simulated: bool

    model_config = {"from_attributes": True}
