from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel


class LocalitySummary(BaseModel):
    locality: str
    zone_count: int
    total_capacity: int
    free_spaces: int
    occupied_spaces: int
    occupancy_pct: float


class AdminOverviewOut(BaseModel):
    total_zones: int
    simulated_zones: int
    total_capacity: int
    total_free_spaces: int
    total_occupied_spaces: int
    unknown_status_zones: int
    restricted_status_zones: int
    occupancy_pct: float
    pending_reports: int
    active_sessions: int
    localities: list[LocalitySummary]
    high_demand_localities: list[LocalitySummary]
    recent_reports: list[dict[str, Any]]
    is_simulated_dataset: bool = True


class HourlyDemandItem(BaseModel):
    hour: str
    sitabuldi: int
    civilLines: int
    mohanNagar: int
    manewada: int
    jaripatka: int
    predictedAvg: int


class ZoneUtilizationItem(BaseModel):
    zone_id: int
    zone_code: str
    zone_name: str
    locality: str
    capacity: int
    free_spaces: int
    occupied_spaces: int
    utilization_pct: float
    session_count: int
    turnover_rate: float
    freshness_bucket: str
    parking_status: str


class ReportVolumeItem(BaseModel):
    report_type: str
    total: int
    pending: int
    verified: int
    rejected: int


class DecisionSupportRecommendation(BaseModel):
    category: str  # field_inspection | signage_review | traffic_management_attention
    priority: str  # high | medium | low
    zone_id: Optional[int] = None
    zone_name: Optional[str] = None
    locality: str
    reason: str
    advisory_note: str = (
        "Recommendation for human review only — not an automatic enforcement action."
    )


class AdminOccupancyAnalyticsOut(BaseModel):
    locality_breakdown: list[LocalitySummary]
    hourly_demand: list[HourlyDemandItem]
    zone_utilization: list[ZoneUtilizationItem]
    report_volume: list[ReportVolumeItem]
    freshness_summary: dict[str, int]
    decision_support: list[DecisionSupportRecommendation]
    recent_search_count: int
    is_simulated_dataset: bool = True


class AdminPredictionAnalyticsOut(BaseModel):
    model_name: str = "random_forest"
    model_version: str
    baseline_model_version: str = "baseline-same-hour-v1"
    horizon_minutes: int = 30
    split_strategy: str = "Chronological time-based split (earliest 80% train / latest 20% holdout)"
    train_start: str = ""
    train_end: str = ""
    test_start: str = ""
    test_end: str = ""
    train_rows: int = 0
    test_rows: int = 0
    synthetic_rows: int = 0
    observed_rows: int = 0
    simulated_mae_pct: float
    simulated_rmse_pct: float
    simulated_r2: float
    baseline_mae_pct: float = 0.0
    baseline_rmse_pct: float = 0.0
    mae_improvement_over_baseline_pct: float = 0.0
    feature_importances: list[dict[str, Any]] = []
    prediction_vs_actual: list[dict[str, Any]] = []
    zone_performance: list[dict[str, Any]] = []
    historical_trends: list[dict[str, Any]] = []
    baseline_vs_observed: list[dict[str, Any]] = []
    zone_forecasts: list[dict[str, Any]]
    data_status: str = "SIMULATED_SYNTHETIC_WITH_DB_CONTEXT"
    accuracy_disclaimer: str = (
        "Evaluation metrics are computed on a chronological time-based holdout of "
        "synthetic pilot time-series data and do NOT demonstrate real-world accuracy."
    )
    is_simulated_dataset: bool = True


class AuditLogOut(BaseModel):
    id: int
    admin_user_id: int
    action: str
    target_table: str
    target_id: Optional[int] = None
    details_json: Optional[dict[str, Any]] = None
    created_at: datetime

    model_config = {"from_attributes": True}
