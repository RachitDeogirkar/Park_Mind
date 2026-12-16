from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class PredictionRequest(BaseModel):
    zone_id: int
    horizon_minutes: int = Field(default=30, ge=5, le=240)


class PredictionDetailOut(BaseModel):
    prediction_id: int
    zone_id: int
    zone_code: str
    zone_name: str
    locality: str
    estimated_capacity: int
    horizon_minutes: int
    predicted_occupancy_pct: float
    predicted_free_spaces: int
    expected_demand: str
    baseline_occupancy_pct: float
    model_name: str
    model_version: str
    data_status: str
    predicted_for: datetime
    generated_at: datetime
    confidence_score: float
    confidence_level: str
    uncertainty_margin_pct: float
    confidence_justified: bool
    justification_reason: str
    is_simulated: bool
    accuracy_disclaimer: str


class PredictionHistoryItem(BaseModel):
    id: int
    zone_id: int
    zone_code: str
    zone_name: str
    locality: str
    horizon_minutes: int
    predicted_occupancy_pct: float
    predicted_free_spaces: int
    actual_observed_occupancy_pct: Optional[float] = None
    confidence_score: float
    model_version: str
    predicted_for: datetime
    created_at: datetime
    is_simulated: bool


class PredictionConfidenceOut(BaseModel):
    zone_id: int
    zone_code: str
    zone_name: str
    parking_status: str
    confidence_score: float
    confidence_level: str
    uncertainty_margin_pct: float
    confidence_justified: bool
    justification_reason: str
    data_status: str
    model_version: str
    last_updated_at: datetime
    is_simulated: bool
    accuracy_disclaimer: str
