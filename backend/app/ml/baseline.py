"""Historical Same-Hour Baseline model for PARKMIND (STEP 2).

Computes historical mean occupancy grouped by (zone_id, hour_of_day) on the
chronological training split, with zone-level and global fallbacks. Also
provides a comparison helper against real recorded DB occupancy.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from app.ml.base import BaseParkingPredictor


class SameHourBaselinePredictor(BaseParkingPredictor):
    """Non-ML historical same-hour average baseline predictor."""

    model_name = "same_hour_baseline"
    model_version = "baseline-same-hour-v1"

    def __init__(self) -> None:
        self._zone_hour_means: dict[tuple[int, int], float] = {}
        self._zone_means: dict[int, float] = {}
        self._global_mean: float = 55.0

    def fit(self, X: pd.DataFrame, y: Any) -> "SameHourBaselinePredictor":
        frame = pd.DataFrame(
            {
                "zone_id": X["zone_id"].astype(int),
                "hour_of_day": X["hour_of_day"].astype(int),
                "target": np.asarray(y, dtype=float),
            }
        )
        self._global_mean = float(frame["target"].mean()) if len(frame) > 0 else 55.0
        self._zone_means = {
            int(zid): float(val)
            for zid, val in frame.groupby("zone_id")["target"].mean().items()
        }
        self._zone_hour_means = {
            (int(zid), int(hr)): float(val)
            for (zid, hr), val in frame.groupby(["zone_id", "hour_of_day"])["target"].mean().items()
        }
        return self

    def get_lookup(self) -> dict[tuple[int, int], float]:
        return dict(self._zone_hour_means)

    @property
    def global_mean(self) -> float:
        return self._global_mean

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        preds: list[float] = []
        for zid, hr in zip(X["zone_id"].astype(int), X["hour_of_day"].astype(int)):
            val = self._zone_hour_means.get(
                (int(zid), int(hr)),
                self._zone_means.get(int(zid), self._global_mean),
            )
            preds.append(float(np.clip(val, 0.0, 100.0)))
        return np.asarray(preds, dtype=float)

    def compare_baseline_vs_observed(
        self,
        zones: list[Any],
        hour_of_day: int,
    ) -> list[dict[str, Any]]:
        """Compare historical same-hour baseline vs actual recorded zone occupancy."""
        comparisons: list[dict[str, Any]] = []
        for z in zones:
            cap = max(1, int(z.estimated_capacity))
            has_real_observation = z.parking_status != "unknown"
            actual_occ_pct = (
                round(max(0.0, min(100.0, ((cap - z.estimated_free_spaces) / cap) * 100.0)), 1)
                if has_real_observation
                else None
            )
            baseline_occ_pct = round(
                self._zone_hour_means.get(
                    (int(z.id), int(hour_of_day)),
                    self._zone_means.get(int(z.id), self._global_mean),
                ),
                1,
            )
            delta = (
                round(actual_occ_pct - baseline_occ_pct, 1)
                if actual_occ_pct is not None
                else None
            )
            comparisons.append(
                {
                    "zone_id": int(z.id),
                    "zone_code": z.zone_code,
                    "zone_name": z.zone_name,
                    "locality": z.locality,
                    "hour_of_day": int(hour_of_day),
                    "baseline_expected_pct": baseline_occ_pct,
                    "actual_recorded_pct": actual_occ_pct,
                    "variance_pct": delta,
                    "observation_status": (
                        "observed_telemetry_available"
                        if has_real_observation
                        else "no_live_observation_unknown_status"
                    ),
                }
            )
        return comparisons
