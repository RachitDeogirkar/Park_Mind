from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.websocket_manager import ws_manager
from app.database.session import get_db
from app.models import Notification, ParkingReport, ParkingZone, User
from app.schemas.activity import ReportCreate, ReportOut
from app.services.exit_signal_service import broadcast_zone_update
from app.services.status_engine import apply_report_transition
from app.services.zone_service import sync_zone_capacity_and_status

router = APIRouter(tags=["Reports"])


def serialize_report(r: ParkingReport, has_conflict: bool = False) -> ReportOut:
    return ReportOut(
        id=r.id,
        user_id=r.user_id,
        zone_id=r.zone_id,
        zone_name=r.zone.zone_name,
        locality=r.zone.locality,
        reporter_name=r.reporter.full_name,
        report_type=r.report_type,
        reported_free_spaces=r.reported_free_spaces,
        notes=r.notes,
        moderation_status=r.moderation_status,
        moderation_reason=r.moderation_reason,
        has_conflict=has_conflict,
        is_simulated=r.is_simulated,
        created_at=r.created_at,
    )


@router.post("/reports", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def create_parking_report(
    payload: ReportCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReportOut:
    zone = db.scalar(
        select(ParkingZone)
        .options(joinedload(ParkingZone.capacity_record), joinedload(ParkingZone.predictions))
        .where(ParkingZone.id == payload.zone_id)
    )
    if not zone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found")

    report = ParkingReport(
        user_id=current_user.id,
        zone_id=zone.id,
        report_type=payload.report_type,
        reported_free_spaces=payload.reported_free_spaces,
        latitude=payload.latitude or zone.latitude,
        longitude=payload.longitude or zone.longitude,
        notes=payload.notes,
        moderation_status="pending",
        is_simulated=True,
    )
    db.add(report)
    db.flush()

    apply_report_transition(db, zone, report)
    if zone.parking_status not in ("unknown", "restricted", "vacating_soon"):
        sync_zone_capacity_and_status(zone)
    elif zone.capacity_record:
        zone.capacity_record.free_spaces = zone.estimated_free_spaces

    db.add(
        Notification(
            user_id=current_user.id,
            title="Report Submitted",
            message=f"Report ({payload.report_type}) recorded for {zone.zone_name}.",
            category="system",
            is_read=False,
            is_simulated=True,
        )
    )
    db.commit()

    created = db.scalar(
        select(ParkingReport)
        .options(joinedload(ParkingReport.zone), joinedload(ParkingReport.reporter))
        .where(ParkingReport.id == report.id)
    )
    assert created is not None

    dto = serialize_report(created)
    ws_manager.broadcast_from_sync(
        "report.created",
        dto.model_dump(mode="json"),
    )
    broadcast_zone_update(zone)
    return dto


@router.get("/reports/mine", response_model=list[ReportOut])
def get_my_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReportOut]:
    rows = (
        db.scalars(
            select(ParkingReport)
            .options(joinedload(ParkingReport.zone), joinedload(ParkingReport.reporter))
            .where(ParkingReport.user_id == current_user.id)
            .order_by(ParkingReport.created_at.desc())
        )
        .unique()
        .all()
    )
    return [serialize_report(r) for r in rows]
