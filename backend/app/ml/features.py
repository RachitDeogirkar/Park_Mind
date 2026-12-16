"""Feature engineering for PARKMIND occupancy forecasting models."""

from __future__ import annotations

import numpy as np
import pandas as pd

LOCALITY_ENCODING: dict[str, int] = {
    "Sitabuldi": 0,
    "Mohan Nagar": 1,
    "Civil Lines": 2,
    "Jaripatka": 3,
    "Manewada": 4,
}

VEHICLE_TYPE_ENCODING: dict[str, int] = {
    "both": 0,
    "two_wheeler": 1,
    "four_wheeler": 2,
}

ZONE_TYPE_ENCODING: dict[str, int] = {
    "On-Street Bay": 0,
    "Off-Street Lot": 1,
    "Multi-Level Plaza": 2,
    "Designated Zone": 3,
    "Restricted Corridor": 4,
}

FEATURE_COLUMNS: list[str] = [
    "zone_id",
    "locality_code",
    "zone_type_code",
    "vehicle_type_code",
    "estimated_capacity",
    "hour_of_day",
    "day_of_week",
    "is_weekend",
    "is_peak_hour",
    "hour_sin",
    "hour_cos",
    "same_hour_baseline_pct",
    "lag_1h_occ_pct",
    "rolling_3h_occ_pct",
    "search_demand_index",
    "active_session_ratio",
    "horizon_minutes",
]

FEATURE_LABELS: dict[str, str] = {
    "same_hour_baseline_pct": "Historical Same-Hour Baseline",
    "rolling_3h_occ_pct": "Rolling 3h Occupancy",
    "lag_1h_occ_pct": "Recent 1h Lag Occupancy",
    "hour_of_day": "Hour of Day",
    "hour_sin": "Cyclical Time (Sin)",
    "hour_cos": "Cyclical Time (Cos)",
    "is_peak_hour": "Peak Rush Window",
    "day_of_week": "Day of Week",
    "is_weekend": "Weekend Flag",
    "locality_code": "Nagpur Locality",
    "zone_id": "Parking Zone ID",
    "estimated_capacity": "Zone Capacity",
    "search_demand_index": "Search Demand Signal",
    "active_session_ratio": "Active Session Ratio",
    "zone_type_code": "Zone Infrastructure Type",
    "vehicle_type_code": "Vehicle Support Class",
    "horizon_minutes": "Prediction Horizon (min)",
}


def engineer_features(
    df: pd.DataFrame,
    same_hour_lookup: dict[tuple[int, int], float] | None = None,
    global_fallback_pct: float = 55.0,
) -> pd.DataFrame:
    """Transform raw time-series DataFrame into clean numerical ML feature matrix.

    Accepts a training-derived `same_hour_lookup` to guarantee zero target leakage
    between train and chronological validation windows.
    """
    out = pd.DataFrame(index=df.index)
    out["zone_id"] = df["zone_id"].astype(int)
    out["locality_code"] = df["locality"].map(lambda v: LOCALITY_ENCODING.get(str(v), 5)).astype(int)
    out["zone_type_code"] = df["zone_type"].map(lambda v: ZONE_TYPE_ENCODING.get(str(v), 1)).astype(int)
    out["vehicle_type_code"] = (
        df["vehicle_type"].map(lambda v: VEHICLE_TYPE_ENCODING.get(str(v), 0)).astype(int)
    )
    out["estimated_capacity"] = df["estimated_capacity"].astype(float)
    out["hour_of_day"] = df["hour_of_day"].astype(int)
    out["day_of_week"] = df["day_of_week"].astype(int)
    out["is_weekend"] = df["is_weekend"].astype(int)
    out["is_peak_hour"] = df["is_peak_hour"].astype(int)

    radians = 2.0 * np.pi * out["hour_of_day"] / 24.0
    out["hour_sin"] = np.sin(radians)
    out["hour_cos"] = np.cos(radians)

    lookup = same_hour_lookup or {}
    out["same_hour_baseline_pct"] = [
        float(lookup.get((int(zid), int(hr)), global_fallback_pct))
        for zid, hr in zip(out["zone_id"], out["hour_of_day"])
    ]
    out["lag_1h_occ_pct"] = df["lag_1h_occ_pct"].astype(float)
    out["rolling_3h_occ_pct"] = df["rolling_3h_occ_pct"].astype(float)
    out["search_demand_index"] = df["search_demand_index"].astype(float)
    out["active_session_ratio"] = df["active_session_ratio"].astype(float)
    out["horizon_minutes"] = df["horizon_minutes"].astype(float)

    return out[FEATURE_COLUMNS]
