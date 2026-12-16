from datetime import datetime
from decimal import Decimal
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


ParkingStatusType = Literal["available", "occupied", "vacating_soon", "unknown", "restricted"]
VehicleType = Literal["two_wheeler", "four_wheeler", "both"]


class ZoneCapacityOut(BaseModel):
    total_capacity: int
    free_spaces: int
    two_wheeler_capacity: int
    two_wheeler_free: int
    four_wheeler_capacity: int
    four_wheeler_free: int
    occupancy_rate: float
    is_simulated: bool
    recorded_at: datetime

    model_config = {"from_attributes": True}


class RestrictionOut(BaseModel):
    id: int
    restriction_type: str
    description: str
    active_days: str
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    is_active: bool
    is_simulated: bool

    model_config = {"from_attributes": True}


class PredictionOut(BaseModel):
    id: int
    horizon_minutes: int
    predicted_occupancy_pct: float
    predicted_free_spaces: int
    confidence_score: float
    model_version: str
    is_simulated: bool
    predicted_for: datetime

    model_config = {"from_attributes": True}


class ParkingZoneBase(BaseModel):
    zone_code: str = Field(min_length=3, max_length=40)
    zone_name: str = Field(min_length=3, max_length=180)
    locality: str = Field(min_length=2, max_length=100)
    latitude: Decimal = Field(ge=-90, le=90)
    longitude: Decimal = Field(ge=-180, le=180)
    zone_geometry: Optional[dict[str, Any]] = None
    safe_entrance_lat: Optional[Decimal] = Field(default=None, ge=-90, le=90)
    safe_entrance_lng: Optional[Decimal] = Field(default=None, ge=-180, le=180)
    zone_type: str = Field(default="Off-Street Lot", max_length=60)
    vehicle_type: VehicleType = "both"
    estimated_capacity: int = Field(ge=1, le=5000)
    estimated_free_spaces: int = Field(ge=0, le=5000)
    parking_status: ParkingStatusType = "available"
    legal_verification_status: str = Field(default="SIMULATED", max_length=40)
    permitted_hours: str = Field(default="07:00 - 22:00 (SIMULATED)", max_length=120)
    verification_source: str = Field(default="SIMULATED_DEMO", max_length=120)
    data_confidence: float = Field(default=0.8, ge=0.0, le=1.0)
    hourly_rate_inr: Decimal = Field(default=Decimal("20.00"), ge=0)
    amenities: Optional[list[str]] = None
    is_simulated: bool = True


class ParkingZoneCreate(ParkingZoneBase):
    pass


class ParkingZoneUpdate(BaseModel):
    zone_name: Optional[str] = Field(default=None, min_length=3, max_length=180)
    locality: Optional[str] = Field(default=None, min_length=2, max_length=100)
    latitude: Optional[Decimal] = Field(default=None, ge=-90, le=90)
    longitude: Optional[Decimal] = Field(default=None, ge=-180, le=180)
    safe_entrance_lat: Optional[Decimal] = Field(default=None, ge=-90, le=90)
    safe_entrance_lng: Optional[Decimal] = Field(default=None, ge=-180, le=180)
    zone_type: Optional[str] = Field(default=None, max_length=60)
    vehicle_type: Optional[VehicleType] = None
    estimated_capacity: Optional[int] = Field(default=None, ge=1, le=5000)
    estimated_free_spaces: Optional[int] = Field(default=None, ge=0, le=5000)
    parking_status: Optional[ParkingStatusType] = None
    status_reason: Optional[str] = Field(default=None, max_length=255)
    legal_verification_status: Optional[str] = Field(default=None, max_length=40)
    permitted_hours: Optional[str] = Field(default=None, max_length=120)
    verification_source: Optional[str] = Field(default=None, max_length=120)
    data_confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    hourly_rate_inr: Optional[Decimal] = Field(default=None, ge=0)
    restriction_type: Optional[str] = Field(default=None, max_length=60)
    restriction_description: Optional[str] = Field(default=None, max_length=255)


class ParkingZoneOut(BaseModel):
    id: int
    zone_code: str
    zone_name: str
    locality: str
    latitude: float
    longitude: float
    zone_geometry: Optional[dict[str, Any]] = None
    safe_entrance_lat: Optional[float] = None
    safe_entrance_lng: Optional[float] = None
    zone_type: str
    vehicle_type: str
    estimated_capacity: int
    estimated_free_spaces: int
    parking_status: str
    status_reason: Optional[str] = None
    legal_verification_status: str
    permitted_hours: str
    last_updated_at: datetime
    verification_source: str
    data_confidence: float
    hourly_rate_inr: float
    amenities: Optional[list[str]] = None
    restriction_summary: Optional[str] = None
    is_simulated: bool
    two_wheeler_free: int = 0
    four_wheeler_free: int = 0
    ai_predicted_occupancy_30m: float = 50.0
    ai_confidence_pct: int = 80

    model_config = {"from_attributes": True}


class ParkingZoneDetailOut(ParkingZoneOut):
    capacity_record: Optional[ZoneCapacityOut] = None
    restrictions: list[RestrictionOut] = []
    latest_prediction: Optional[PredictionOut] = None
