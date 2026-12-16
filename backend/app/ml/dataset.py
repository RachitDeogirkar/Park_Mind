"""Chronological dataset builder for PARKMIND occupancy forecasting.

Generates a deterministic multi-day hourly occupancy time series calibrated to
each Nagpur pilot zone's locality profile and capacity, and blends in any
real recorded database observations (ParkingZoneCapacity / active sessions /
verified reports) so the historical baseline can be compared against observed data.

IMPORTANT: Synthetic training rows are explicitly tagged is_synthetic=True and
must NEVER be represented as real-world historical parking telemetry.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import numpy as np
import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ParkingReport, ParkingSession, ParkingZone, SearchEvent


LOCALITY_DIURNAL_PEAKS: dict[str, dict[str, float]] = {
    "Sitabuldi": {"morning": 0.72, "midday": 0.88, "evening": 0.94, "night": 0.24, "weekend_boost": 0.08},
    "Mohan Nagar": {"morning": 0.66, "midday": 0.78, "evening": 0.86, "night": 0.20, "weekend_boost": 0.03},
    "Civil Lines": {"morning": 0.74, "midday": 0.82, "evening": 0.56, "night": 0.16, "weekend_boost": -0.14},
    "Jaripatka": {"morning": 0.58, "midday": 0.70, "evening": 0.89, "night": 0.25, "weekend_boost": 0.09},
    "Manewada": {"morning": 0.50, "midday": 0.60, "evening": 0.79, "night": 0.22, "weekend_boost": 0.07},
}


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _diurnal_curve(hour: int, profile: dict[str, float]) -> float:
    """Smooth urban parking occupancy shape across 24 hours."""
    if 0 <= hour < 6:
        return profile["night"] * 0.75
    if 6 <= hour < 10:
        frac = (hour - 6) / 4.0
        return profile["night"] + frac * (profile["morning"] - profile["night"])
    if 10 <= hour < 14:
        frac = (hour - 10) / 4.0
        return profile["morning"] + frac * (profile["midday"] - profile["morning"])
    if 14 <= hour < 19:
        frac = (hour - 14) / 5.0
        return profile["midday"] + frac * (profile["evening"] - profile["midday"])
    if 19 <= hour < 23:
        frac = (hour - 19) / 4.0
        return profile["evening"] - frac * (profile["evening"] - profile["night"])
    return profile["night"]


def build_training_dataframe(
    db: Session,
    days: int = 21,
    anchor_time: datetime | None = None,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Construct chronological hourly dataset + metadata on synthetic vs observed rows."""
    now = _ensure_utc(anchor_time or datetime.now(timezone.utc)).replace(
        minute=0, second=0, microsecond=0
    )
    zones = db.scalars(
        select(ParkingZone).where(ParkingZone.is_active.is_(True)).order_by(ParkingZone.id)
    ).all()

    if not zones:
        return pd.DataFrame(), {"synthetic_rows": 0, "observed_rows": 0, "zone_count": 0}

    sessions = db.scalars(select(ParkingSession)).all()
    reports = db.scalars(select(ParkingReport)).all()
    searches = db.scalars(select(SearchEvent)).all()

    active_sessions_by_zone: dict[int, int] = {}
    for s in sessions:
        if s.status in ("active", "grace_period", "leaving"):
            active_sessions_by_zone[s.zone_id] = active_sessions_by_zone.get(s.zone_id, 0) + 1

    search_counts_by_locality: dict[str, int] = {}
    for ev in searches:
        if ev.locality_filter:
            key = ev.locality_filter.strip().lower()
            search_counts_by_locality[key] = search_counts_by_locality.get(key, 0) + 1

    report_counts_by_zone: dict[int, int] = {}
    for rep in reports:
        report_counts_by_zone[rep.zone_id] = report_counts_by_zone.get(rep.zone_id, 0) + 1

    rng = np.random.default_rng(42)
    start_ts = now - timedelta(days=days)
    total_hours = days * 24

    rows: list[dict[str, Any]] = []
    synthetic_rows = 0
    observed_rows = 0

    for zone in zones:
        profile = LOCALITY_DIURNAL_PEAKS.get(
            zone.locality,
            {"morning": 0.58, "midday": 0.68, "evening": 0.74, "night": 0.20, "weekend_boost": 0.04},
        )
        zone_cap = max(1, zone.estimated_capacity)
        current_occ_pct = round(
            max(0.0, min(100.0, ((zone_cap - zone.estimated_free_spaces) / zone_cap) * 100.0)),
            2,
        )
        zone_bias = ((zone.id % 5) - 2) * 3.2
        loc_search_idx = min(1.0, search_counts_by_locality.get(zone.locality.lower(), 0) / 10.0)
        zone_active_ratio = min(1.0, active_sessions_by_zone.get(zone.id, 0) / zone_cap)
        zone_report_signal = min(1.0, report_counts_by_zone.get(zone.id, 0) / 6.0)

        prev_occ = 35.0
        occ_history: list[float] = []

        for h_idx in range(total_hours):
            ts = start_ts + timedelta(hours=h_idx)
            hour = ts.hour
            dow = ts.weekday()
            is_weekend = 1 if dow >= 5 else 0

            base_fraction = _diurnal_curve(hour, profile)
            if is_weekend:
                base_fraction += profile["weekend_boost"]
            # Slight deterministic mid-week traffic effect
            if dow in (2, 4) and 17 <= hour <= 20:
                base_fraction += 0.04

            # Search demand correlates mildly with evening & weekend surges
            search_demand = float(
                np.clip(
                    0.25 * base_fraction
                    + 0.45 * loc_search_idx
                    + 0.15 * is_weekend
                    + rng.normal(0.0, 0.05),
                    0.0,
                    1.0,
                )
            )
            noise = float(rng.normal(0.0, 3.8))
            occ_pct = float(
                np.clip(base_fraction * 100.0 + zone_bias + search_demand * 6.5 + noise, 4.0, 99.0)
            )

            # On the final timestamp, anchor with actual recorded DB observation if zone isn't unknown
            is_observed_snapshot = (h_idx == total_hours - 1) and (zone.parking_status != "unknown")
            if is_observed_snapshot:
                occ_pct = current_occ_pct
                observed_rows += 1
            else:
                synthetic_rows += 1

            lag_1h = occ_history[-1] if occ_history else occ_pct
            rolling_3h = float(np.mean(occ_history[-3:])) if occ_history else occ_pct
            occ_history.append(occ_pct)
            prev_occ = occ_pct

            rows.append(
                {
                    "timestamp": ts,
                    "zone_id": zone.id,
                    "zone_code": zone.zone_code,
                    "zone_name": zone.zone_name,
                    "locality": zone.locality,
                    "zone_type": zone.zone_type,
                    "vehicle_type": zone.vehicle_type,
                    "estimated_capacity": zone_cap,
                    "parking_status": zone.parking_status,
                    "hour_of_day": hour,
                    "day_of_week": dow,
                    "is_weekend": is_weekend,
                    "is_peak_hour": 1 if (9 <= hour <= 12 or 17 <= hour <= 20) else 0,
                    "lag_1h_occ_pct": round(lag_1h, 2),
                    "rolling_3h_occ_pct": round(rolling_3h, 2),
                    "search_demand_index": round(search_demand, 3),
                    "active_session_ratio": round(zone_active_ratio, 3),
                    "report_activity_index": round(zone_report_signal, 3),
                    "horizon_minutes": 30,
                    "occupancy_pct": round(occ_pct, 2),
                    "is_synthetic": not is_observed_snapshot,
                }
            )
            _ = prev_occ

    df = pd.DataFrame(rows).sort_values(["timestamp", "zone_id"]).reset_index(drop=True)
    meta = {
        "synthetic_rows": synthetic_rows,
        "observed_rows": observed_rows,
        "zone_count": len(zones),
        "days": days,
    }
    return df, meta
