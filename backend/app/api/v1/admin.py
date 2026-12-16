import random
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_admin
from app.api.v1.reports import serialize_report
from app.core.websocket_manager import ws_manager
from app.database.session import get_db
from app.ml import prediction_pipeline
from app.models import (
    AdminAuditLog,
    ParkingReport,
    ParkingRestriction,
    ParkingSession,
    ParkingZone,
    ParkingZoneCapacity,
    PredictionRecord,
    SearchEvent,
    User,
)
from app.schemas.activity import ReportOut, ReportReviewRequest
from app.schemas.admin import (
    AdminOccupancyAnalyticsOut,
    AdminOverviewOut,
    AdminPredictionAnalyticsOut,
    AuditLogOut,
    DecisionSupportRecommendation,
    HourlyDemandItem,
    LocalitySummary,
    ReportVolumeItem,
    ZoneUtilizationItem,
)
from app.schemas.zone import ParkingZoneCreate, ParkingZoneOut, ParkingZoneUpdate
from app.services.exit_signal_service import broadcast_zone_update
from app.services.zone_service import (
    record_admin_audit,
    serialize_zone,
    sync_zone_capacity_and_status,
)

router = APIRouter(prefix="/admin", tags=["Admin Operations & Analytics"])


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _compute_localities(zones: list[ParkingZone]) -> list[LocalitySummary]:
    grouped: dict[str, list[ParkingZone]] = {}
    for z in zones:
        grouped.setdefault(z.locality, []).append(z)

    summaries: list[LocalitySummary] = []
    for locality, items in sorted(grouped.items()):
        cap = sum(i.estimated_capacity for i in items)
        free = sum(i.estimated_free_spaces for i in items)
        occ = max(0, cap - free)
        pct = round((occ / cap) * 100, 1) if cap > 0 else 0.0
        summaries.append(
            LocalitySummary(
                locality=locality,
                zone_count=len(items),
                total_capacity=cap,
                free_spaces=free,
                occupied_spaces=occ,
                occupancy_pct=pct,
            )
        )
    return summaries


def _conflicting_zone_ids(reports: list[ParkingReport]) -> set[int]:
    by_zone: dict[int, set[str]] = {}
    conflict_zones: set[int] = set()
    for r in reports:
        by_zone.setdefault(r.zone_id, set()).add(r.report_type)
        if r.report_type in ("incorrect_info", "unverified_zone"):
            conflict_zones.add(r.zone_id)

    for zid, types in by_zone.items():
        has_occ = bool(types & {"occupied", "full_lot"})
        has_avail = bool(types & {"available", "availability_update"})
        if has_occ and has_avail:
            conflict_zones.add(zid)
    return conflict_zones


@router.post("/zones", response_model=ParkingZoneOut, status_code=status.HTTP_201_CREATED)
def admin_create_zone(
    payload: ParkingZoneCreate,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ParkingZoneOut:
    existing = db.scalar(
        select(ParkingZone).where(ParkingZone.zone_code == payload.zone_code)
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A zone with this zone_code already exists",
        )

    if payload.estimated_free_spaces > payload.estimated_capacity:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="estimated_free_spaces cannot exceed estimated_capacity",
        )

    now = datetime.now(timezone.utc)
    zone = ParkingZone(
        zone_code=payload.zone_code,
        zone_name=payload.zone_name,
        locality=payload.locality,
        latitude=payload.latitude,
        longitude=payload.longitude,
        zone_geometry=payload.zone_geometry,
        safe_entrance_lat=payload.safe_entrance_lat or payload.latitude,
        safe_entrance_lng=payload.safe_entrance_lng or payload.longitude,
        zone_type=payload.zone_type,
        vehicle_type=payload.vehicle_type,
        estimated_capacity=payload.estimated_capacity,
        estimated_free_spaces=payload.estimated_free_spaces,
        parking_status=payload.parking_status,
        legal_verification_status=payload.legal_verification_status,
        permitted_hours=payload.permitted_hours,
        last_updated_at=now,
        verification_source=payload.verification_source,
        data_confidence=payload.data_confidence,
        hourly_rate_inr=payload.hourly_rate_inr,
        amenities=payload.amenities or ["SIMULATED"],
        is_simulated=payload.is_simulated,
        is_active=True,
        created_by_user_id=admin_user.id,
    )
    db.add(zone)
    db.flush()

    occ_rate = (
        (zone.estimated_capacity - zone.estimated_free_spaces) / zone.estimated_capacity
        if zone.estimated_capacity > 0
        else 0.0
    )
    db.add(
        ParkingZoneCapacity(
            zone_id=zone.id,
            total_capacity=zone.estimated_capacity,
            free_spaces=zone.estimated_free_spaces,
            two_wheeler_capacity=round(zone.estimated_capacity * 0.5),
            two_wheeler_free=round(zone.estimated_free_spaces * 0.5),
            four_wheeler_capacity=zone.estimated_capacity - round(zone.estimated_capacity * 0.5),
            four_wheeler_free=zone.estimated_free_spaces - round(zone.estimated_free_spaces * 0.5),
            occupancy_rate=round(occ_rate, 4),
            is_simulated=zone.is_simulated,
            recorded_at=now,
        )
    )
    db.add(
        ParkingRestriction(
            zone_id=zone.id,
            restriction_type="admin_created",
            description="SIMULATED restriction placeholder",
            active_days="Mon-Sun",
            is_active=True,
            is_simulated=zone.is_simulated,
        )
    )
    db.add(
        PredictionRecord(
            zone_id=zone.id,
            horizon_minutes=30,
            predicted_occupancy_pct=round(occ_rate * 100, 1),
            predicted_free_spaces=zone.estimated_free_spaces,
            confidence_score=zone.data_confidence,
            model_version="simulated-baseline-v1",
            is_simulated=zone.is_simulated,
            predicted_for=now + timedelta(minutes=30),
        )
    )
    record_admin_audit(
        db,
        admin_user.id,
        action="CREATE_ZONE",
        target_table="parking_zones",
        target_id=zone.id,
        details={"zone_code": zone.zone_code, "is_simulated": zone.is_simulated},
    )
    db.commit()

    created = db.scalar(
        select(ParkingZone)
        .options(
            joinedload(ParkingZone.capacity_record),
            joinedload(ParkingZone.predictions),
            joinedload(ParkingZone.restrictions),
        )
        .where(ParkingZone.id == zone.id)
    )
    assert created is not None
    broadcast_zone_update(created)
    return serialize_zone(created)


@router.patch("/zones/{zone_id}", response_model=ParkingZoneOut)
def admin_update_zone(
    zone_id: int,
    payload: ParkingZoneUpdate,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ParkingZoneOut:
    zone = db.scalar(
        select(ParkingZone)
        .options(
            joinedload(ParkingZone.capacity_record),
            joinedload(ParkingZone.predictions),
            joinedload(ParkingZone.restrictions),
        )
        .where(ParkingZone.id == zone_id, ParkingZone.is_active.is_(True))
    )
    if not zone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found")

    updates = payload.model_dump(exclude_unset=True)
    restriction_type = updates.pop("restriction_type", None)
    restriction_desc = updates.pop("restriction_description", None)

    for field, value in updates.items():
        setattr(zone, field, value)

    if zone.estimated_free_spaces > zone.estimated_capacity:
        zone.estimated_free_spaces = zone.estimated_capacity

    if restriction_desc is not None or restriction_type is not None:
        existing_r = zone.restrictions[0] if zone.restrictions else None
        if existing_r:
            if restriction_type is not None:
                existing_r.restriction_type = restriction_type
            if restriction_desc is not None:
                existing_r.description = restriction_desc
        else:
            db.add(
                ParkingRestriction(
                    zone_id=zone.id,
                    restriction_type=restriction_type or "admin_updated",
                    description=restriction_desc or "Updated by municipal admin",
                    active_days="Mon-Sun",
                    is_active=True,
                    is_simulated=zone.is_simulated,
                )
            )

    zone.last_updated_at = datetime.now(timezone.utc)
    if updates.get("parking_status") == "restricted" or updates.get(
        "legal_verification_status"
    ) in ("RESTRICTED_UNVERIFIED", "suspended", "revoked"):
        zone.parking_status = "restricted"
        zone.estimated_free_spaces = 0
        zone.status_reason = (
            updates.get("status_reason")
            or "Marked restricted or unverified by Municipal Admin."
        )
    elif "parking_status" not in updates and "estimated_free_spaces" in updates:
        sync_zone_capacity_and_status(zone)
    elif zone.capacity_record:
        zone.capacity_record.total_capacity = zone.estimated_capacity
        zone.capacity_record.free_spaces = zone.estimated_free_spaces
        zone.capacity_record.occupancy_rate = (
            round(
                (zone.estimated_capacity - zone.estimated_free_spaces) / zone.estimated_capacity,
                4,
            )
            if zone.estimated_capacity > 0
            else 0.0
        )

    record_admin_audit(
        db,
        admin_user.id,
        action="UPDATE_ZONE",
        target_table="parking_zones",
        target_id=zone.id,
        details={
            **{k: str(v) for k, v in updates.items()},
            **(
                {"restriction_description": restriction_desc}
                if restriction_desc is not None
                else {}
            ),
        },
    )
    db.commit()
    db.refresh(zone)
    broadcast_zone_update(zone)
    return serialize_zone(zone)


@router.delete("/zones/{zone_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_zone(
    zone_id: int,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> None:
    zone = db.scalar(select(ParkingZone).where(ParkingZone.id == zone_id))
    if not zone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found")

    record_admin_audit(
        db,
        admin_user.id,
        action="DELETE_ZONE",
        target_table="parking_zones",
        target_id=zone.id,
        details={"zone_code": zone.zone_code},
    )
    db.delete(zone)
    db.commit()


@router.post("/zones/simulate-tick", response_model=list[ParkingZoneOut])
def admin_simulate_telemetry_tick(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[ParkingZoneOut]:
    zones = (
        db.scalars(
            select(ParkingZone)
            .options(
                joinedload(ParkingZone.capacity_record),
                joinedload(ParkingZone.predictions),
                joinedload(ParkingZone.restrictions),
            )
            .where(ParkingZone.is_active.is_(True), ParkingZone.is_simulated.is_(True))
        )
        .unique()
        .all()
    )
    now = datetime.now(timezone.utc)
    for z in zones:
        if z.parking_status in ("unknown", "restricted"):
            continue
        delta = random.randint(-2, 2)
        z.estimated_free_spaces = max(0, min(z.estimated_capacity, z.estimated_free_spaces + delta))
        z.last_updated_at = now
        sync_zone_capacity_and_status(z)

    record_admin_audit(
        db,
        admin_user.id,
        action="SIMULATE_TELEMETRY_TICK",
        target_table="parking_zones",
        target_id=None,
        details={"zones_updated": len(zones)},
    )
    db.commit()
    for z in zones:
        broadcast_zone_update(z)
    return [serialize_zone(z) for z in zones]


@router.get("/reports", response_model=list[ReportOut])
def admin_list_reports(
    moderation_status: Optional[str] = Query(default=None),
    conflicting_only: bool = Query(default=False),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[ReportOut]:
    _ = admin_user
    all_rows = (
        db.scalars(
            select(ParkingReport)
            .options(joinedload(ParkingReport.zone), joinedload(ParkingReport.reporter))
            .order_by(ParkingReport.created_at.desc())
        )
        .unique()
        .all()
    )
    conflict_zones = _conflicting_zone_ids(list(all_rows))

    result = []
    for r in all_rows:
        if moderation_status and moderation_status != "all" and r.moderation_status != moderation_status:
            continue
        has_conflict = r.zone_id in conflict_zones
        if conflicting_only and not has_conflict:
            continue
        result.append(serialize_report(r, has_conflict=has_conflict))
    return result


@router.patch("/reports/{report_id}/review", response_model=ReportOut)
def admin_review_report(
    report_id: int,
    payload: ReportReviewRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ReportOut:
    report = db.scalar(
        select(ParkingReport)
        .options(
            joinedload(ParkingReport.zone).joinedload(ParkingZone.capacity_record),
            joinedload(ParkingReport.zone).joinedload(ParkingZone.predictions),
            joinedload(ParkingReport.reporter),
        )
        .where(ParkingReport.id == report_id)
    )
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")

    now = datetime.now(timezone.utc)
    report.moderation_status = payload.decision
    report.moderation_reason = payload.moderation_reason
    report.reviewed_by_user_id = admin_user.id
    report.reviewed_at = now

    if payload.decision == "verified":
        zone = report.zone
        if zone.parking_status != "restricted":
            if report.reported_free_spaces is not None:
                zone.estimated_free_spaces = min(
                    zone.estimated_capacity, max(0, report.reported_free_spaces)
                )
                zone.parking_status = (
                    "occupied" if zone.estimated_free_spaces == 0 else "available"
                )
                sync_zone_capacity_and_status(zone)
            elif report.report_type in ("full_lot", "occupied"):
                zone.estimated_free_spaces = 0
                zone.parking_status = "occupied"
                sync_zone_capacity_and_status(zone)
            elif report.report_type == "vacating_soon":
                zone.parking_status = "vacating_soon"
            elif report.report_type in ("available", "availability_update"):
                zone.estimated_free_spaces = max(1, zone.estimated_free_spaces)
                zone.parking_status = "available"
                sync_zone_capacity_and_status(zone)
            zone.last_updated_at = now

    record_admin_audit(
        db,
        admin_user.id,
        action=f"REVIEW_REPORT_{payload.decision.upper()}",
        target_table="parking_reports",
        target_id=report.id,
        details={
            "zone_id": report.zone_id,
            "decision": payload.decision,
            "moderation_reason": payload.moderation_reason or "",
        },
    )
    db.commit()
    db.refresh(report)
    dto = serialize_report(report)
    ws_manager.broadcast_from_sync("report.reviewed", dto.model_dump(mode="json"))
    broadcast_zone_update(report.zone)
    return dto


@router.get("/audit-logs", response_model=list[AuditLogOut])
def admin_list_audit_logs(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[AuditLogOut]:
    _ = admin_user
    rows = db.scalars(
        select(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(100)
    ).all()
    return [AuditLogOut.model_validate(r) for r in rows]


@router.get("/analytics/overview", response_model=AdminOverviewOut)
def admin_analytics_overview(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewOut:
    _ = admin_user
    zones = db.scalars(select(ParkingZone).where(ParkingZone.is_active.is_(True))).all()
    total_cap = sum(z.estimated_capacity for z in zones)
    total_free = sum(z.estimated_free_spaces for z in zones)
    total_occ = max(0, total_cap - total_free)
    occ_pct = round((total_occ / total_cap) * 100, 1) if total_cap > 0 else 0.0

    unknown_zones = sum(1 for z in zones if z.parking_status == "unknown")
    restricted_zones = sum(1 for z in zones if z.parking_status == "restricted")

    pending_reports = (
        db.scalar(
            select(func.count(ParkingReport.id)).where(
                ParkingReport.moderation_status == "pending"
            )
        )
        or 0
    )
    active_sessions = (
        db.scalar(
            select(func.count(ParkingSession.id)).where(
                ParkingSession.status.in_(["active", "grace_period", "leaving"])
            )
        )
        or 0
    )

    recent_reports_rows = (
        db.scalars(
            select(ParkingReport)
            .options(joinedload(ParkingReport.zone), joinedload(ParkingReport.reporter))
            .order_by(ParkingReport.created_at.desc())
            .limit(6)
        )
        .unique()
        .all()
    )
    recent_reports = [
        {
            "id": r.id,
            "zone_name": r.zone.zone_name,
            "locality": r.zone.locality,
            "report_type": r.report_type,
            "moderation_status": r.moderation_status,
            "notes": r.notes,
            "created_at": r.created_at.isoformat(),
        }
        for r in recent_reports_rows
    ]

    localities = _compute_localities(list(zones))
    high_demand = sorted(localities, key=lambda l: l.occupancy_pct, reverse=True)

    return AdminOverviewOut(
        total_zones=len(zones),
        simulated_zones=sum(1 for z in zones if z.is_simulated),
        total_capacity=total_cap,
        total_free_spaces=total_free,
        total_occupied_spaces=total_occ,
        unknown_status_zones=unknown_zones,
        restricted_status_zones=restricted_zones,
        occupancy_pct=occ_pct,
        pending_reports=pending_reports,
        active_sessions=active_sessions,
        localities=localities,
        high_demand_localities=high_demand,
        recent_reports=recent_reports,
    )


@router.get("/analytics/occupancy", response_model=AdminOccupancyAnalyticsOut)
def admin_analytics_occupancy(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOccupancyAnalyticsOut:
    _ = admin_user
    now = datetime.now(timezone.utc)
    zones = db.scalars(select(ParkingZone).where(ParkingZone.is_active.is_(True))).all()
    sessions = db.scalars(select(ParkingSession)).all()
    reports = db.scalars(select(ParkingReport)).all()
    search_count = db.scalar(select(func.count(SearchEvent.id))) or 0

    sess_count_by_zone: dict[int, int] = {}
    for s in sessions:
        sess_count_by_zone[s.zone_id] = sess_count_by_zone.get(s.zone_id, 0) + 1

    freshness_summary = {"fresh_lt_15m": 0, "aging_15_60m": 0, "stale_gt_60m": 0}
    zone_utilization: list[ZoneUtilizationItem] = []

    for z in zones:
        occ = max(0, z.estimated_capacity - z.estimated_free_spaces)
        util_pct = round((occ / z.estimated_capacity) * 100, 1) if z.estimated_capacity > 0 else 0.0
        s_count = sess_count_by_zone.get(z.id, 0)
        turnover = round(s_count / max(1, z.estimated_capacity), 2)

        age_mins = (now - _ensure_utc(z.last_updated_at)).total_seconds() / 60.0
        if age_mins <= 15:
            bucket = "Fresh (<15m)"
            freshness_summary["fresh_lt_15m"] += 1
        elif age_mins <= 60:
            bucket = "Aging (15-60m)"
            freshness_summary["aging_15_60m"] += 1
        else:
            bucket = "Stale (>60m)"
            freshness_summary["stale_gt_60m"] += 1

        zone_utilization.append(
            ZoneUtilizationItem(
                zone_id=z.id,
                zone_code=z.zone_code,
                zone_name=z.zone_name,
                locality=z.locality,
                capacity=z.estimated_capacity,
                free_spaces=z.estimated_free_spaces,
                occupied_spaces=occ,
                utilization_pct=util_pct,
                session_count=s_count,
                turnover_rate=turnover,
                freshness_bucket=bucket,
                parking_status=z.parking_status,
            )
        )

    # Report volume by type
    vol_map: dict[str, dict[str, int]] = {}
    for r in reports:
        entry = vol_map.setdefault(
            r.report_type, {"total": 0, "pending": 0, "verified": 0, "rejected": 0}
        )
        entry["total"] += 1
        if r.moderation_status in entry:
            entry[r.moderation_status] += 1

    report_volume = [
        ReportVolumeItem(report_type=rtype, **counts)
        for rtype, counts in sorted(vol_map.items())
    ]

    # Non-automatic human-review Decision Support recommendations
    recommendations: list[DecisionSupportRecommendation] = []
    conflict_zids = _conflicting_zone_ids(list(reports))

    for z in zones:
        occ = max(0, z.estimated_capacity - z.estimated_free_spaces)
        util_pct = round((occ / z.estimated_capacity) * 100, 1) if z.estimated_capacity > 0 else 0.0

        if z.parking_status == "unknown" or z.id in conflict_zids:
            recommendations.append(
                DecisionSupportRecommendation(
                    category="field_inspection",
                    priority="high",
                    zone_id=z.id,
                    zone_name=z.zone_name,
                    locality=z.locality,
                    reason=(
                        "Zone telemetry is UNKNOWN or has conflicting driver reports; "
                        "recommended for field inspection."
                    ),
                )
            )
        if z.parking_status == "restricted" or z.legal_verification_status in (
            "pending_review",
            "RESTRICTED_UNVERIFIED",
        ):
            recommendations.append(
                DecisionSupportRecommendation(
                    category="signage_review",
                    priority="medium",
                    zone_id=z.id,
                    zone_name=z.zone_name,
                    locality=z.locality,
                    reason=(
                        "Restricted or unverified legal status — review physical no-parking "
                        "or permit signage on site."
                    ),
                )
            )
        if util_pct >= 80.0 and z.parking_status != "restricted":
            recommendations.append(
                DecisionSupportRecommendation(
                    category="traffic_management_attention",
                    priority="high" if util_pct >= 90.0 else "medium",
                    zone_id=z.id,
                    zone_name=z.zone_name,
                    locality=z.locality,
                    reason=(
                        f"High utilization ({util_pct}%) — candidate for traffic-management "
                        "review or overflow bay planning."
                    ),
                )
            )

    hourly_demo = [
        HourlyDemandItem(hour="06:00", sitabuldi=22, civilLines=15, mohanNagar=18, manewada=14, jaripatka=16, predictedAvg=17),
        HourlyDemandItem(hour="08:00", sitabuldi=48, civilLines=44, mohanNagar=41, manewada=32, jaripatka=38, predictedAvg=41),
        HourlyDemandItem(hour="10:00", sitabuldi=78, civilLines=72, mohanNagar=66, manewada=51, jaripatka=62, predictedAvg=66),
        HourlyDemandItem(hour="12:00", sitabuldi=89, civilLines=75, mohanNagar=74, manewada=58, jaripatka=71, predictedAvg=73),
        HourlyDemandItem(hour="14:00", sitabuldi=82, civilLines=68, mohanNagar=69, manewada=54, jaripatka=65, predictedAvg=68),
        HourlyDemandItem(hour="16:00", sitabuldi=86, civilLines=62, mohanNagar=76, manewada=64, jaripatka=77, predictedAvg=73),
        HourlyDemandItem(hour="18:00", sitabuldi=95, civilLines=54, mohanNagar=84, manewada=78, jaripatka=89, predictedAvg=80),
        HourlyDemandItem(hour="20:00", sitabuldi=88, civilLines=38, mohanNagar=71, manewada=69, jaripatka=82, predictedAvg=70),
        HourlyDemandItem(hour="22:00", sitabuldi=42, civilLines=18, mohanNagar=34, manewada=31, jaripatka=39, predictedAvg=33),
    ]

    return AdminOccupancyAnalyticsOut(
        locality_breakdown=_compute_localities(list(zones)),
        hourly_demand=hourly_demo,
        zone_utilization=zone_utilization,
        report_volume=report_volume,
        freshness_summary=freshness_summary,
        decision_support=recommendations,
        recent_search_count=search_count,
    )


def _build_admin_prediction_analytics(
    db: Session,
    horizon_minutes: int = 30,
    force_retrain: bool = False,
) -> AdminPredictionAnalyticsOut:
    report = prediction_pipeline.train_and_evaluate(db, force_retrain=force_retrain)
    zones = db.scalars(
        select(ParkingZone).where(ParkingZone.is_active.is_(True)).order_by(ParkingZone.id)
    ).all()

    zone_forecasts = []
    for z in zones:
        res = prediction_pipeline.predict_zone(db, z, horizon_minutes=horizon_minutes)
        zone_forecasts.append(
            {
                "zone_id": z.id,
                "zone_code": z.zone_code,
                "zone_name": z.zone_name,
                "locality": z.locality,
                "estimated_capacity": z.estimated_capacity,
                "horizon_minutes": res.horizon_minutes,
                "predicted_occupancy_pct": res.predicted_occupancy_pct,
                "predicted_free_spaces": res.predicted_free_spaces,
                "expected_demand": res.expected_demand,
                "baseline_occupancy_pct": res.baseline_occupancy_pct,
                "confidence_score": res.confidence.confidence_score,
                "confidence_level": res.confidence.confidence_level,
                "uncertainty_margin_pct": res.confidence.uncertainty_margin_pct,
                "confidence_justified": res.confidence.confidence_justified,
                "justification_reason": res.confidence.justification_reason,
                "predicted_for": res.predicted_for.isoformat(),
                "model_version": res.model_version,
                "data_status": res.data_status,
                "is_simulated": z.is_simulated,
            }
        )

    zone_perf_dicts = [
        {
            "zone_id": zm.zone_id,
            "zone_code": zm.zone_code,
            "zone_name": zm.zone_name,
            "locality": zm.locality,
            "sample_count": zm.sample_count,
            "rf_mae_pct": zm.rf_mae_pct,
            "baseline_mae_pct": zm.baseline_mae_pct,
            "rf_rmse_pct": zm.rf_rmse_pct,
            "mae_improvement_pct": zm.mae_improvement_pct,
            "actual_avg_pct": zm.actual_avg_pct,
            "predicted_avg_pct": zm.predicted_avg_pct,
            "baseline_avg_pct": zm.baseline_avg_pct,
        }
        for zm in report.zone_performance
    ]

    return AdminPredictionAnalyticsOut(
        model_name=report.model_name,
        model_version=report.model_version,
        baseline_model_version=report.baseline_model_version,
        horizon_minutes=horizon_minutes,
        split_strategy=report.split_strategy,
        train_start=report.train_start,
        train_end=report.train_end,
        test_start=report.test_start,
        test_end=report.test_end,
        train_rows=report.train_rows,
        test_rows=report.test_rows,
        synthetic_rows=report.synthetic_rows,
        observed_rows=report.observed_rows,
        simulated_mae_pct=report.rf_mae_pct,
        simulated_rmse_pct=report.rf_rmse_pct,
        simulated_r2=report.rf_r2,
        baseline_mae_pct=report.baseline_mae_pct,
        baseline_rmse_pct=report.baseline_rmse_pct,
        mae_improvement_over_baseline_pct=report.mae_improvement_over_baseline_pct,
        feature_importances=report.feature_importances,
        prediction_vs_actual=report.prediction_vs_actual,
        zone_performance=zone_perf_dicts,
        historical_trends=report.historical_trends,
        baseline_vs_observed=report.baseline_vs_observed,
        zone_forecasts=zone_forecasts,
        data_status=report.data_status,
        accuracy_disclaimer=report.accuracy_disclaimer,
        is_simulated_dataset=True,
    )


@router.get("/analytics/predictions", response_model=AdminPredictionAnalyticsOut)
def admin_analytics_predictions(
    horizon_minutes: int = Query(default=30, ge=5, le=240),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminPredictionAnalyticsOut:
    _ = admin_user
    return _build_admin_prediction_analytics(
        db, horizon_minutes=horizon_minutes, force_retrain=False
    )


@router.post("/analytics/predictions/retrain", response_model=AdminPredictionAnalyticsOut)
def admin_retrain_predictions(
    horizon_minutes: int = Query(default=30, ge=5, le=240),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminPredictionAnalyticsOut:
    result = _build_admin_prediction_analytics(
        db, horizon_minutes=horizon_minutes, force_retrain=True
    )
    record_admin_audit(
        db,
        admin_user.id,
        action="RETRAIN_ML_MODEL",
        target_table="prediction_records",
        target_id=None,
        details={
            "model_version": result.model_version,
            "horizon_minutes": horizon_minutes,
            "rf_mae_pct": result.simulated_mae_pct,
            "baseline_mae_pct": result.baseline_mae_pct,
        },
    )
    db.commit()
    return result
