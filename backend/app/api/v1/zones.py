from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_optional_user
from app.database.session import get_db
from app.models import ParkingZone, SearchEvent, User
from app.schemas.zone import ParkingZoneDetailOut, ParkingZoneOut
from app.services.exit_signal_service import evaluate_vacancy_claim_expiries
from app.services.status_engine import evaluate_session_expiries
from app.services.zone_service import serialize_zone, serialize_zone_detail

router = APIRouter(prefix="/zones", tags=["Parking Zones"])


@router.get("", response_model=list[ParkingZoneOut])
def list_parking_zones(
    locality: Optional[str] = Query(default=None),
    parking_status: Optional[str] = Query(default=None, alias="status"),
    vehicle_type: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> list[ParkingZoneOut]:
    evaluate_session_expiries(db)
    evaluate_vacancy_claim_expiries(db)
    stmt = (
        select(ParkingZone)
        .options(joinedload(ParkingZone.capacity_record), joinedload(ParkingZone.predictions))
        .where(ParkingZone.is_active.is_(True))
    )
    if locality and locality.lower() != "all":
        stmt = stmt.where(ParkingZone.locality.ilike(f"%{locality}%"))
    if parking_status and parking_status.lower() != "all":
        stmt = stmt.where(ParkingZone.parking_status == parking_status)
    if vehicle_type and vehicle_type.lower() != "all":
        stmt = stmt.where(
            or_(
                ParkingZone.vehicle_type == "both",
                ParkingZone.vehicle_type == vehicle_type,
            )
        )

    zones = db.scalars(stmt.order_by(ParkingZone.id)).unique().all()
    return [serialize_zone(z) for z in zones]


@router.get("/search", response_model=list[ParkingZoneOut])
def search_parking_zones(
    q: str = Query(default="", max_length=255),
    locality: Optional[str] = Query(default=None),
    parking_status: Optional[str] = Query(default=None, alias="status"),
    vehicle_type: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
) -> list[ParkingZoneOut]:
    evaluate_session_expiries(db)
    evaluate_vacancy_claim_expiries(db)
    stmt = (
        select(ParkingZone)
        .options(joinedload(ParkingZone.capacity_record), joinedload(ParkingZone.predictions))
        .where(ParkingZone.is_active.is_(True))
    )

    clean_q = q.strip()
    if clean_q:
        pattern = f"%{clean_q}%"
        stmt = stmt.where(
            or_(
                ParkingZone.zone_name.ilike(pattern),
                ParkingZone.locality.ilike(pattern),
                ParkingZone.zone_code.ilike(pattern),
                ParkingZone.zone_type.ilike(pattern),
            )
        )
    if locality and locality.lower() != "all":
        stmt = stmt.where(ParkingZone.locality.ilike(f"%{locality}%"))
    if parking_status and parking_status.lower() != "all":
        stmt = stmt.where(ParkingZone.parking_status == parking_status)
    if vehicle_type and vehicle_type.lower() != "all":
        stmt = stmt.where(
            or_(
                ParkingZone.vehicle_type == "both",
                ParkingZone.vehicle_type == vehicle_type,
            )
        )

    zones = db.scalars(stmt.order_by(ParkingZone.estimated_free_spaces.desc())).unique().all()

    db.add(
        SearchEvent(
            user_id=current_user.id if current_user else None,
            query_text=clean_q or "(filter_only)",
            locality_filter=locality,
            vehicle_filter=vehicle_type,
            results_count=len(zones),
        )
    )
    db.commit()

    return [serialize_zone(z) for z in zones]


@router.get("/{zone_id}", response_model=ParkingZoneDetailOut)
def get_parking_zone_details(
    zone_id: int,
    db: Session = Depends(get_db),
) -> ParkingZoneDetailOut:
    evaluate_session_expiries(db)
    evaluate_vacancy_claim_expiries(db)
    zone = db.scalar(
        select(ParkingZone)
        .options(
            joinedload(ParkingZone.capacity_record),
            joinedload(ParkingZone.restrictions),
            joinedload(ParkingZone.predictions),
        )
        .where(ParkingZone.id == zone_id, ParkingZone.is_active.is_(True))
    )
    if not zone:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Parking zone not found",
        )
    return serialize_zone_detail(zone)
