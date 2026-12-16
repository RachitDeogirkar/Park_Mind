from sqlalchemy.orm import Session

from app.models import AdminAuditLog, ParkingZone
from app.schemas.zone import ParkingZoneDetailOut, ParkingZoneOut, PredictionOut, RestrictionOut, ZoneCapacityOut


def serialize_zone(zone: ParkingZone) -> ParkingZoneOut:
    cap = zone.capacity_record
    latest_pred = (
        sorted(zone.predictions, key=lambda p: p.created_at, reverse=True)[0]
        if zone.predictions
        else None
    )
    active_restr = (
        next((r.description for r in zone.restrictions if r.is_active), None)
        if "restrictions" in zone.__dict__ and zone.restrictions
        else None
    )
    return ParkingZoneOut(
        id=zone.id,
        zone_code=zone.zone_code,
        zone_name=zone.zone_name,
        locality=zone.locality,
        latitude=float(zone.latitude),
        longitude=float(zone.longitude),
        zone_geometry=zone.zone_geometry,
        safe_entrance_lat=float(zone.safe_entrance_lat) if zone.safe_entrance_lat is not None else None,
        safe_entrance_lng=float(zone.safe_entrance_lng) if zone.safe_entrance_lng is not None else None,
        zone_type=zone.zone_type,
        vehicle_type=zone.vehicle_type,
        estimated_capacity=zone.estimated_capacity,
        estimated_free_spaces=zone.estimated_free_spaces,
        parking_status=zone.parking_status,
        status_reason=zone.status_reason,
        legal_verification_status=zone.legal_verification_status,
        permitted_hours=zone.permitted_hours,
        last_updated_at=zone.last_updated_at,
        verification_source=zone.verification_source,
        data_confidence=zone.data_confidence,
        hourly_rate_inr=float(zone.hourly_rate_inr),
        amenities=zone.amenities or [],
        restriction_summary=active_restr,
        is_simulated=zone.is_simulated,
        two_wheeler_free=cap.two_wheeler_free if cap else 0,
        four_wheeler_free=cap.four_wheeler_free if cap else 0,
        ai_predicted_occupancy_30m=latest_pred.predicted_occupancy_pct if latest_pred else 50.0,
        ai_confidence_pct=round((latest_pred.confidence_score if latest_pred else zone.data_confidence) * 100),
    )


def serialize_zone_detail(zone: ParkingZone) -> ParkingZoneDetailOut:
    base = serialize_zone(zone)
    latest_pred = (
        sorted(zone.predictions, key=lambda p: p.created_at, reverse=True)[0]
        if zone.predictions
        else None
    )
    return ParkingZoneDetailOut(
        **base.model_dump(),
        capacity_record=ZoneCapacityOut.model_validate(zone.capacity_record)
        if zone.capacity_record
        else None,
        restrictions=[RestrictionOut.model_validate(r) for r in zone.restrictions],
        latest_prediction=PredictionOut.model_validate(latest_pred) if latest_pred else None,
    )


def sync_zone_capacity_and_status(zone: ParkingZone) -> None:
    if zone.parking_status == "restricted" or zone.legal_verification_status in (
        "RESTRICTED_UNVERIFIED",
        "suspended",
        "revoked",
    ):
        zone.parking_status = "restricted"
        zone.estimated_free_spaces = 0
    elif zone.estimated_free_spaces <= 0:
        zone.estimated_free_spaces = 0
        if zone.parking_status not in ("unknown", "restricted", "vacating_soon"):
            zone.parking_status = "occupied"
    else:
        if zone.parking_status not in ("unknown", "restricted", "vacating_soon"):
            zone.parking_status = "available"

    if zone.capacity_record:
        cap = zone.capacity_record
        cap.total_capacity = zone.estimated_capacity
        cap.free_spaces = zone.estimated_free_spaces
        cap.occupancy_rate = round(
            (zone.estimated_capacity - zone.estimated_free_spaces) / zone.estimated_capacity,
            4,
        ) if zone.estimated_capacity > 0 else 0.0


def record_admin_audit(
    db: Session,
    admin_user_id: int,
    action: str,
    target_table: str,
    target_id: int | None,
    details: dict | None = None,
) -> None:
    db.add(
        AdminAuditLog(
            admin_user_id=admin_user_id,
            action=action,
            target_table=target_table,
            target_id=target_id,
            details_json=details,
        )
    )
