"""End-to-end training, chronological evaluation, and prediction orchestration."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ml.base import (
    BaseParkingPredictor,
    ConfidenceAssessment,
    EvaluationReport,
    PredictionResult,
    ZoneEvaluationMetric,
)
from app.ml.baseline import SameHourBaselinePredictor
from app.ml.dataset import LOCALITY_DIURNAL_PEAKS, build_training_dataframe
from app.ml.features import engineer_features
from app.ml.random_forest_model import RandomForestParkingPredictor
from app.models import ParkingZone


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _demand_tier(occupancy_pct: float) -> str:
    if occupancy_pct >= 85.0:
        return "very_high"
    if occupancy_pct >= 68.0:
        return "high"
    if occupancy_pct >= 42.0:
        return "moderate"
    return "low"


class ParkingPredictionPipeline:
    """Modular training, chronological validation, and inference manager."""

    def __init__(self, primary_model: BaseParkingPredictor | None = None) -> None:
        self._baseline = SameHourBaselinePredictor()
        self._model: BaseParkingPredictor = primary_model or RandomForestParkingPredictor()
        self._last_report: EvaluationReport | None = None
        self._latest_zone_stats: dict[int, dict[str, float]] = {}
        self._trained_at: datetime | None = None
        self._lock = Lock()

    @property
    def model_version(self) -> str:
        return self._model.model_version

    def _needs_training(self) -> bool:
        if self._last_report is None or self._trained_at is None:
            return True
        return (datetime.now(timezone.utc) - self._trained_at) > timedelta(minutes=30)

    def train_and_evaluate(
        self,
        db: Session,
        force_retrain: bool = False,
        train_ratio: float = 0.8,
    ) -> EvaluationReport:
        """Build chronological dataset, perform time-based split, fit, and evaluate."""
        with self._lock:
            if not force_retrain and not self._needs_training() and self._last_report is not None:
                return self._last_report

            df, meta = build_training_dataframe(db, days=21)
            zones = db.scalars(
                select(ParkingZone).where(ParkingZone.is_active.is_(True)).order_by(ParkingZone.id)
            ).all()

            if df.empty:
                empty_report = EvaluationReport(
                    model_name=self._model.model_name,
                    model_version=self._model.model_version,
                    baseline_model_version=self._baseline.model_version,
                    split_strategy="chronological_time_split_80_20",
                    train_start="",
                    train_end="",
                    test_start="",
                    test_end="",
                    train_rows=0,
                    test_rows=0,
                    synthetic_rows=0,
                    observed_rows=0,
                    rf_mae_pct=0.0,
                    rf_rmse_pct=0.0,
                    rf_r2=0.0,
                    baseline_mae_pct=0.0,
                    baseline_rmse_pct=0.0,
                    mae_improvement_over_baseline_pct=0.0,
                    data_status="NO_ACTIVE_ZONES",
                )
                self._last_report = empty_report
                return empty_report

            # Strict chronological time-based split (NO random shuffling)
            unique_timestamps = sorted(df["timestamp"].unique())
            split_idx = max(1, min(len(unique_timestamps) - 1, int(len(unique_timestamps) * train_ratio)))
            cutoff_ts = unique_timestamps[split_idx]

            train_df = df[df["timestamp"] < cutoff_ts].copy()
            test_df = df[df["timestamp"] >= cutoff_ts].copy()

            # Fit Same-Hour Baseline strictly on training split
            self._baseline.fit(train_df[["zone_id", "hour_of_day"]], train_df["occupancy_pct"])
            lookup = self._baseline.get_lookup()

            X_train = engineer_features(
                train_df, same_hour_lookup=lookup, global_fallback_pct=self._baseline.global_mean
            )
            y_train = train_df["occupancy_pct"].to_numpy(dtype=float)

            X_test = engineer_features(
                test_df, same_hour_lookup=lookup, global_fallback_pct=self._baseline.global_mean
            )
            y_test = test_df["occupancy_pct"].to_numpy(dtype=float)

            # Fit modular primary model (Random Forest by default)
            self._model.fit(X_train, y_train)

            rf_test_pred, rf_test_std = self._model.predict_with_uncertainty(X_test)
            baseline_test_pred = self._baseline.predict(test_df[["zone_id", "hour_of_day"]])

            rf_mae = float(mean_absolute_error(y_test, rf_test_pred))
            rf_rmse = float(np.sqrt(mean_squared_error(y_test, rf_test_pred)))
            rf_r2 = float(r2_score(y_test, rf_test_pred)) if len(y_test) > 1 else 0.0

            base_mae = float(mean_absolute_error(y_test, baseline_test_pred))
            base_rmse = float(np.sqrt(mean_squared_error(y_test, baseline_test_pred)))
            mae_imp = round(base_mae - rf_mae, 2)

            # Build prediction vs actual time series (latest 36 chronological hours aggregated across fleet)
            eval_df = test_df[["timestamp", "zone_id", "zone_code", "zone_name", "locality", "hour_of_day"]].copy()
            eval_df["actual_pct"] = y_test
            eval_df["rf_pred_pct"] = rf_test_pred
            eval_df["baseline_pred_pct"] = baseline_test_pred
            eval_df["rf_std_pct"] = rf_test_std

            hourly_series = (
                eval_df.groupby("timestamp", as_index=False)
                .agg(
                    actual_pct=("actual_pct", "mean"),
                    rf_pred_pct=("rf_pred_pct", "mean"),
                    baseline_pred_pct=("baseline_pred_pct", "mean"),
                    rf_std_pct=("rf_std_pct", "mean"),
                )
                .sort_values("timestamp")
                .tail(36)
            )
            prediction_vs_actual = [
                {
                    "timestamp": pd.Timestamp(row["timestamp"]).isoformat(),
                    "label": pd.Timestamp(row["timestamp"]).strftime("%b %d %H:%M"),
                    "actual_occupancy_pct": round(float(row["actual_pct"]), 1),
                    "rf_predicted_pct": round(float(row["rf_pred_pct"]), 1),
                    "baseline_predicted_pct": round(float(row["baseline_pred_pct"]), 1),
                    "confidence_lower_pct": round(
                        max(0.0, float(row["rf_pred_pct"] - 1.5 * row["rf_std_pct"])), 1
                    ),
                    "confidence_upper_pct": round(
                        min(100.0, float(row["rf_pred_pct"] + 1.5 * row["rf_std_pct"])), 1
                    ),
                }
                for _, row in hourly_series.iterrows()
            ]

            # Per-zone performance breakdown on held-out window
            zone_metrics: list[ZoneEvaluationMetric] = []
            for zid, grp in eval_df.groupby("zone_id"):
                z_actual = grp["actual_pct"].to_numpy(dtype=float)
                z_rf = grp["rf_pred_pct"].to_numpy(dtype=float)
                z_base = grp["baseline_pred_pct"].to_numpy(dtype=float)
                z_rf_mae = float(mean_absolute_error(z_actual, z_rf))
                z_base_mae = float(mean_absolute_error(z_actual, z_base))
                z_rf_rmse = float(np.sqrt(mean_squared_error(z_actual, z_rf)))
                first_row = grp.iloc[0]
                zone_metrics.append(
                    ZoneEvaluationMetric(
                        zone_id=int(zid),
                        zone_code=str(first_row["zone_code"]),
                        zone_name=str(first_row["zone_name"]),
                        locality=str(first_row["locality"]),
                        sample_count=len(grp),
                        rf_mae_pct=round(z_rf_mae, 2),
                        baseline_mae_pct=round(z_base_mae, 2),
                        rf_rmse_pct=round(z_rf_rmse, 2),
                        mae_improvement_pct=round(z_base_mae - z_rf_mae, 2),
                        actual_avg_pct=round(float(np.mean(z_actual)), 1),
                        predicted_avg_pct=round(float(np.mean(z_rf)), 1),
                        baseline_avg_pct=round(float(np.mean(z_base)), 1),
                    )
                )
            zone_metrics.sort(key=lambda m: m.rf_mae_pct)

            # Historical 24-hour diurnal trend (comparing historical training mean vs test actual vs RF)
            hist_train = (
                train_df.groupby("hour_of_day", as_index=False)["occupancy_pct"]
                .mean()
                .rename(columns={"occupancy_pct": "historical_baseline_pct"})
            )
            hist_test = eval_df.groupby("hour_of_day", as_index=False).agg(
                recent_actual_pct=("actual_pct", "mean"),
                rf_predicted_pct=("rf_pred_pct", "mean"),
            )
            merged_hist = pd.merge(hist_train, hist_test, on="hour_of_day", how="left").sort_values(
                "hour_of_day"
            )
            historical_trends = [
                {
                    "hour": f"{int(r['hour_of_day']):02d}:00",
                    "historical_baseline_pct": round(float(r["historical_baseline_pct"]), 1),
                    "recent_actual_pct": round(
                        float(
                            r["recent_actual_pct"]
                            if pd.notna(r["recent_actual_pct"])
                            else r["historical_baseline_pct"]
                        ),
                        1,
                    ),
                    "rf_predicted_pct": round(
                        float(
                            r["rf_predicted_pct"]
                            if pd.notna(r["rf_predicted_pct"])
                            else r["historical_baseline_pct"]
                        ),
                        1,
                    ),
                }
                for _, r in merged_hist.iterrows()
            ]

            # Latest lag stats per zone for real-time inference
            latest_by_zone: dict[int, dict[str, float]] = {}
            for zid, grp in df.groupby("zone_id"):
                tail3 = grp.sort_values("timestamp").tail(3)
                latest_by_zone[int(zid)] = {
                    "lag_1h_occ_pct": float(tail3["occupancy_pct"].iloc[-1]),
                    "rolling_3h_occ_pct": float(tail3["occupancy_pct"].mean()),
                    "search_demand_index": float(tail3["search_demand_index"].iloc[-1]),
                    "active_session_ratio": float(tail3["active_session_ratio"].iloc[-1]),
                }
            self._latest_zone_stats = latest_by_zone

            current_hour = datetime.now(timezone.utc).hour
            baseline_vs_observed = self._baseline.compare_baseline_vs_observed(
                list(zones), current_hour
            )

            data_status = (
                "SYNTHETIC_PILOT_WITH_DB_SNAPSHOTS"
                if meta["observed_rows"] > 0
                else "SYNTHETIC_PILOT_ONLY"
            )

            report = EvaluationReport(
                model_name=self._model.model_name,
                model_version=self._model.model_version,
                baseline_model_version=self._baseline.model_version,
                split_strategy="Chronological time-based split (earliest 80% train / latest 20% holdout)",
                train_start=pd.Timestamp(train_df["timestamp"].min()).isoformat(),
                train_end=pd.Timestamp(train_df["timestamp"].max()).isoformat(),
                test_start=pd.Timestamp(test_df["timestamp"].min()).isoformat(),
                test_end=pd.Timestamp(test_df["timestamp"].max()).isoformat(),
                train_rows=len(train_df),
                test_rows=len(test_df),
                synthetic_rows=int(meta["synthetic_rows"]),
                observed_rows=int(meta["observed_rows"]),
                rf_mae_pct=round(rf_mae, 2),
                rf_rmse_pct=round(rf_rmse, 2),
                rf_r2=round(rf_r2, 3),
                baseline_mae_pct=round(base_mae, 2),
                baseline_rmse_pct=round(base_rmse, 2),
                mae_improvement_over_baseline_pct=mae_imp,
                feature_importances=self._model.feature_importances(),
                prediction_vs_actual=prediction_vs_actual,
                zone_performance=zone_metrics,
                historical_trends=historical_trends,
                baseline_vs_observed=baseline_vs_observed,
                data_status=data_status,
            )
            self._last_report = report
            self._trained_at = datetime.now(timezone.utc)
            return report

    def assess_confidence_for_zone(
        self,
        zone: ParkingZone,
        tree_std_pct: float = 6.0,
        now: datetime | None = None,
    ) -> ConfidenceAssessment:
        """Compute honest prediction confidence & justification (STEP 5 / STEP 6)."""
        ref_now = _ensure_utc(now or datetime.now(timezone.utc))
        age_minutes = max(0.0, (ref_now - _ensure_utc(zone.last_updated_at)).total_seconds() / 60.0)
        reasons: list[str] = []
        justified = True

        # Base confidence from zone data_confidence + RF ensemble agreement
        dispersion_penalty = min(0.35, (tree_std_pct / 25.0))
        score = float(np.clip(zone.data_confidence - dispersion_penalty, 0.15, 0.92))

        if zone.parking_status == "restricted":
            score = min(score, 0.35)
            justified = False
            reasons.append(
                "Zone is legally RESTRICTED or unverified; occupancy predictions are suppressed/uncertain."
            )
        elif zone.parking_status == "unknown":
            score = min(score, 0.45)
            justified = False
            reasons.append(
                "Current zone status is UNKNOWN or stale; confidence is downgraded pending fresh field/driver confirmation."
            )

        if age_minutes > 60:
            score = min(score, 0.55)
            justified = False
            reasons.append(
                f"Live telemetry is {int(age_minutes)} minutes old (>60m); increased uncertainty interval applies."
            )

        if tree_std_pct > 10.0:
            justified = False
            reasons.append(
                f"Random Forest tree variance is elevated (±{tree_std_pct:.1f} percentage points)."
            )

        if zone.is_simulated:
            # Never overclaim accuracy on synthetic data
            score = min(score, 0.78)
            reasons.append(
                "Trained on synthetic Nagpur pilot curves (SIMULATED); confidence reflects model stability, not real-world accuracy."
            )
        elif justified:
            reasons.append(
                "Fresh telemetry and low Random Forest ensemble variance support this estimate."
            )

        level = "high" if (justified and score >= 0.72) else "moderate" if score >= 0.50 else "low_uncertain"
        uncertainty_margin = round(max(4.5, min(28.0, tree_std_pct * 1.6 + (6.0 if not justified else 0.0))), 1)

        return ConfidenceAssessment(
            confidence_score=round(score, 2),
            confidence_level=level,
            uncertainty_margin_pct=uncertainty_margin,
            confidence_justified=justified,
            justification_reason=" ".join(reasons),
        )

    def predict_zone(
        self,
        db: Session,
        zone: ParkingZone,
        horizon_minutes: int = 30,
        target_time: datetime | None = None,
    ) -> PredictionResult:
        """Predict occupancy, free spaces, demand tier, and confidence for a single zone."""
        report = self.train_and_evaluate(db, force_retrain=False)
        generated_at = datetime.now(timezone.utc)
        predicted_for = _ensure_utc(target_time or (generated_at + timedelta(minutes=horizon_minutes)))

        # Restricted zones cannot promise public parking availability
        if zone.parking_status == "restricted":
            conf = self.assess_confidence_for_zone(zone, tree_std_pct=14.0, now=generated_at)
            return PredictionResult(
                zone_id=zone.id,
                predicted_occupancy_pct=100.0,
                predicted_free_spaces=0,
                expected_demand="restricted",
                baseline_occupancy_pct=100.0,
                model_name=self._model.model_name,
                model_version=self._model.model_version,
                data_status=report.data_status,
                predicted_for=predicted_for,
                generated_at=generated_at,
                horizon_minutes=horizon_minutes,
                confidence=conf,
                is_simulated=zone.is_simulated,
            )

        cap = max(1, int(zone.estimated_capacity))
        current_occ_pct = max(0.0, min(100.0, ((cap - zone.estimated_free_spaces) / cap) * 100.0))
        cached = self._latest_zone_stats.get(zone.id, {})
        lag_1h = current_occ_pct if zone.parking_status != "unknown" else cached.get("lag_1h_occ_pct", 55.0)
        rolling_3h = cached.get("rolling_3h_occ_pct", lag_1h)

        # Blend live observation toward same-hour forecast depending on horizon
        row = pd.DataFrame(
            [
                {
                    "zone_id": zone.id,
                    "locality": zone.locality,
                    "zone_type": zone.zone_type,
                    "vehicle_type": zone.vehicle_type,
                    "estimated_capacity": cap,
                    "hour_of_day": predicted_for.hour,
                    "day_of_week": predicted_for.weekday(),
                    "is_weekend": 1 if predicted_for.weekday() >= 5 else 0,
                    "is_peak_hour": 1 if (9 <= predicted_for.hour <= 12 or 17 <= predicted_for.hour <= 20) else 0,
                    "lag_1h_occ_pct": lag_1h,
                    "rolling_3h_occ_pct": rolling_3h,
                    "search_demand_index": cached.get("search_demand_index", 0.35),
                    "active_session_ratio": cached.get("active_session_ratio", 0.05),
                    "horizon_minutes": horizon_minutes,
                }
            ]
        )
        X_infer = engineer_features(
            row,
            same_hour_lookup=self._baseline.get_lookup(),
            global_fallback_pct=self._baseline.global_mean,
        )
        rf_mean_arr, rf_std_arr = self._model.predict_with_uncertainty(X_infer)
        base_arr = self._baseline.predict(row[["zone_id", "hour_of_day"]])

        rf_occ = float(rf_mean_arr[0])
        base_occ = float(base_arr[0])
        tree_std = float(rf_std_arr[0])

        # Adjust slightly by horizon relative to current known telemetry when available
        if zone.parking_status != "unknown":
            horizon_weight = min(1.0, horizon_minutes / 90.0)
            blended_occ = (1.0 - horizon_weight * 0.55) * current_occ_pct + (horizon_weight * 0.55) * rf_occ
            # Also lightly pull toward locality curve for longer horizons (>60m)
            if horizon_minutes >= 60 and zone.locality in LOCALITY_DIURNAL_PEAKS:
                blended_occ = 0.7 * blended_occ + 0.3 * base_occ
            final_occ = float(np.clip(blended_occ, 0.0, 100.0))
        else:
            final_occ = rf_occ

        predicted_free = max(0, min(cap, int(round(cap * (1.0 - final_occ / 100.0)))))
        conf = self.assess_confidence_for_zone(zone, tree_std_pct=tree_std, now=generated_at)

        return PredictionResult(
            zone_id=zone.id,
            predicted_occupancy_pct=round(final_occ, 1),
            predicted_free_spaces=predicted_free,
            expected_demand=_demand_tier(final_occ),
            baseline_occupancy_pct=round(base_occ, 1),
            model_name=self._model.model_name,
            model_version=self._model.model_version,
            data_status=report.data_status,
            predicted_for=predicted_for,
            generated_at=generated_at,
            horizon_minutes=horizon_minutes,
            confidence=conf,
            is_simulated=zone.is_simulated,
        )


prediction_pipeline = ParkingPredictionPipeline()
