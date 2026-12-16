"""Abstract interfaces and data contracts for PARKMIND occupancy prediction models.

Designed to be modular so alternative models (e.g., XGBoost, LightGBM, LSTM)
can implement BaseParkingPredictor and drop into ParkingPredictionPipeline.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any


@dataclass(frozen=True)
class ConfidenceAssessment:
    confidence_score: float  # 0.0 .. 1.0
    confidence_level: str  # "high" | "moderate" | "low_uncertain"
    uncertainty_margin_pct: float
    confidence_justified: bool
    justification_reason: str


@dataclass(frozen=True)
class PredictionResult:
    zone_id: int
    predicted_occupancy_pct: float
    predicted_free_spaces: int
    expected_demand: str  # "low" | "moderate" | "high" | "very_high"
    baseline_occupancy_pct: float
    model_name: str
    model_version: str
    data_status: str
    predicted_for: datetime
    generated_at: datetime
    horizon_minutes: int
    confidence: ConfidenceAssessment
    is_simulated: bool = True
    accuracy_disclaimer: str = (
        "Trained predominantly on synthetic Nagpur pilot data (SIMULATED). "
        "Does NOT demonstrate real-world accuracy."
    )


@dataclass
class ZoneEvaluationMetric:
    zone_id: int
    zone_code: str
    zone_name: str
    locality: str
    sample_count: int
    rf_mae_pct: float
    baseline_mae_pct: float
    rf_rmse_pct: float
    mae_improvement_pct: float
    actual_avg_pct: float
    predicted_avg_pct: float
    baseline_avg_pct: float


@dataclass
class EvaluationReport:
    model_name: str
    model_version: str
    baseline_model_version: str
    split_strategy: str
    train_start: str
    train_end: str
    test_start: str
    test_end: str
    train_rows: int
    test_rows: int
    synthetic_rows: int
    observed_rows: int
    rf_mae_pct: float
    rf_rmse_pct: float
    rf_r2: float
    baseline_mae_pct: float
    baseline_rmse_pct: float
    mae_improvement_over_baseline_pct: float
    feature_importances: list[dict[str, Any]] = field(default_factory=list)
    prediction_vs_actual: list[dict[str, Any]] = field(default_factory=list)
    zone_performance: list[ZoneEvaluationMetric] = field(default_factory=list)
    historical_trends: list[dict[str, Any]] = field(default_factory=list)
    baseline_vs_observed: list[dict[str, Any]] = field(default_factory=list)
    data_status: str = "SIMULATED_SYNTHETIC_WITH_DB_CONTEXT"
    accuracy_disclaimer: str = (
        "Evaluation metrics are computed on a chronological time-based holdout of "
        "synthetic pilot time-series data and do NOT demonstrate real-world accuracy."
    )


class BaseParkingPredictor(ABC):
    """Contract for pluggable PARKMIND parking occupancy forecasting models."""

    model_name: str = "base"
    model_version: str = "0.0.0"

    @abstractmethod
    def fit(self, X: Any, y: Any) -> "BaseParkingPredictor":
        """Train the predictor on feature matrix X and target occupancy % y."""

    @abstractmethod
    def predict(self, X: Any) -> Any:
        """Return predicted occupancy percentages (0..100)."""

    def predict_with_uncertainty(self, X: Any) -> tuple[Any, Any]:
        """Return (mean_predictions, uncertainty_std_pct).

        Subclasses with ensemble variance or quantile heads override this method.
        """
        preds = self.predict(X)
        return preds, [12.0 for _ in range(len(preds))]

    def feature_importances(self) -> list[dict[str, Any]]:
        """Optional normalized feature importance weights for interpretability."""
        return []
