from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.database.session import get_db
from app.models import Notification, ParkingSession, ParkingZone, User, VacancyClaim
from app.schemas.activity import SessionExtendRequest, SessionOut, SessionStartRequest
from app.services.exit_signal_service import (
    broadcast_zone_update,
    create_exit_signal,
    evaluate_vacancy_claim_expiries,
)
from app.services.status_engine import (
    GRACE_PERIOD_MINUTES,
    evaluate_session_expiries,
    is_zone_restricted,
)
from app.services.zone_service import sync_zone_capacity_and_status

router = APIRouter(prefix="/sessions", tags=["Parking Sessions"])


def _serialize_session(s: ParkingSession) -> SessionOut:
    return SessionOut(
        id=s.id,
        user_id=s.user_id,
        zone_id=s.zone_id,
        zone_name=s.zone.zone_name,
        locality=s.zone.locality,
        vehicle_number=s.vehicle_number,
        vehicle_type=s.vehicle_type,
        status=s.status,
        expected_duration_minutes=s.expected_duration_minutes,
        started_at=s.started_at,
        expected_end_at=s.expected_end_at,
        grace_ends_at=s.grace_ends_at,
        ended_at=s.ended_at,
        duration_minutes=s.duration_minutes,
        estimated_cost_inr=float(s.estimated_cost_inr),
        is_simulated=s.is_simulated,
    )


@router.post("/start", response_model=SessionOut, status_code=status.HTTP_201_CREATED)
def start_parking_session(
    payload: SessionStartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionOut:
    zone = db.scalar(
        select(ParkingZone)
        .options(joinedload(ParkingZone.capacity_record))
        .where(ParkingZone.id == payload.zone_id, ParkingZone.is_active.is_(True))
    )
    if not zone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found")

    if is_zone_restricted(zone):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Parking is restricted or unverified in this zone",
        )

    if zone.estimated_free_spaces <= 0 or zone.parking_status == "occupied":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected zone has no estimated free spaces",
        )

    now = datetime.now(timezone.utc)
    expected_end = now + timedelta(minutes=payload.expected_duration_minutes)
    grace_end = expected_end + timedelta(minutes=GRACE_PERIOD_MINUTES)
    billed_hours = max(1, (payload.expected_duration_minutes + 59) // 60)

    session = ParkingSession(
        user_id=current_user.id,
        zone_id=zone.id,
        vehicle_number=payload.vehicle_number or current_user.vehicle_plate or "MH-31-DEMO-01",
        vehicle_type=payload.vehicle_type,
        status="active",
        expected_duration_minutes=payload.expected_duration_minutes,
        started_at=now,
        expected_end_at=expected_end,
        grace_ends_at=grace_end,
        duration_minutes=0,
        estimated_cost_inr=zone.hourly_rate_inr * Decimal(billed_hours),
        is_simulated=zone.is_simulated,
    )
    db.add(session)

    zone.estimated_free_spaces = max(0, zone.estimated_free_spaces - 1)
    zone.last_updated_at = now
    if zone.estimated_free_spaces == 0:
        zone.parking_status = "occupied"
        zone.status_reason = "Active parking sessions fill estimated capacity."
    else:
        zone.parking_status = "available"
        zone.status_reason = "Active session recorded; remaining bays available."
    sync_zone_capacity_and_status(zone)

    db.add(
        Notification(
            user_id=current_user.id,
            title="SIMULATED — Parked Here",
            message=(
                f"Session started at {zone.zone_name} for {payload.expected_duration_minutes} mins "
                f"(30-min grace period after expected end)."
            ),
            category="session",
            is_read=False,
            is_simulated=True,
        )
    )
    db.commit()

    created = db.scalar(
        select(ParkingSession)
        .options(joinedload(ParkingSession.zone).joinedload(ParkingZone.capacity_record), joinedload(ParkingSession.zone).joinedload(ParkingZone.predictions))
        .where(ParkingSession.id == session.id)
    )
    assert created is not None
    broadcast_zone_update(created.zone)
    return _serialize_session(created)


@router.post("/{session_id}/leaving", response_model=SessionOut)
def mark_session_leaving(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionOut:
    session = db.scalar(
        select(ParkingSession)
        .options(
            joinedload(ParkingSession.zone).joinedload(ParkingZone.capacity_record),
            joinedload(ParkingSession.zone).joinedload(ParkingZone.predictions),
        )
        .where(ParkingSession.id == session_id, ParkingSession.user_id == current_user.id)
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")

    if session.status not in ("active", "grace_period"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only active or grace-period sessions can be marked leaving",
        )

    session.status = "leaving"
    create_exit_signal(
        db,
        user=current_user,
        zone=session.zone,
        estimated_window_minutes=5,
        vehicle_type=session.vehicle_type,
        claim_type="leaving_now",
    )
    db.refresh(session)
    return _serialize_session(session)


@router.post("/{session_id}/extend", response_model=SessionOut)
def extend_parking_session(
    session_id: int,
    payload: SessionExtendRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionOut:
    session = db.scalar(
        select(ParkingSession)
        .options(joinedload(ParkingSession.zone))
        .where(ParkingSession.id == session_id, ParkingSession.user_id == current_user.id)
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")

    if session.status not in ("active", "grace_period"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Expired or completed sessions cannot be extended",
        )

    now = datetime.now(timezone.utc)
    base_end = session.expected_end_at
    if base_end.tzinfo is None:
        base_end = base_end.replace(tzinfo=timezone.utc)
    anchor = max(now, base_end)

    session.expected_duration_minutes += payload.additional_minutes
    session.expected_end_at = anchor + timedelta(minutes=payload.additional_minutes)
    session.grace_ends_at = session.expected_end_at + timedelta(minutes=GRACE_PERIOD_MINUTES)
    session.status = "active"
    billed_hours = max(1, (session.expected_duration_minutes + 59) // 60)
    session.estimated_cost_inr = session.zone.hourly_rate_inr * Decimal(billed_hours)

    db.add(
        Notification(
            user_id=current_user.id,
            title="Parking Time Extended",
            message=(
                f"Extended {session.zone.zone_name} by {payload.additional_minutes} minutes."
            ),
            category="session",
            is_read=False,
            is_simulated=session.is_simulated,
        )
    )
    db.commit()
    db.refresh(session)
    return _serialize_session(session)


@router.post("/{session_id}/end", response_model=SessionOut)
def end_parking_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionOut:
    session = db.scalar(
        select(ParkingSession)
        .options(
            joinedload(ParkingSession.zone).joinedload(ParkingZone.capacity_record),
            joinedload(ParkingSession.zone).joinedload(ParkingZone.predictions),
        )
        .where(ParkingSession.id == session_id, ParkingSession.user_id == current_user.id)
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")

    if session.status not in ("active", "grace_period", "leaving"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Session is already completed or expired",
        )

    now = datetime.now(timezone.utc)
    started = session.started_at
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    elapsed_mins = max(1, int((now - started).total_seconds() // 60))
    hours_billed = max(1, (elapsed_mins + 59) // 60)

    session.status = "completed"
    session.ended_at = now
    session.duration_minutes = elapsed_mins
    session.estimated_cost_inr = session.zone.hourly_rate_inr * Decimal(hours_billed)

    active_claim = db.scalar(
        select(VacancyClaim).where(
            VacancyClaim.user_id == current_user.id,
            VacancyClaim.zone_id == session.zone_id,
            VacancyClaim.status == "active",
        )
    )
    if active_claim:
        active_claim.status = "confirmed_vacated"
        active_claim.confirmed_at = now

    zone = session.zone
    if not is_zone_restricted(zone):
        zone.estimated_free_spaces = min(zone.estimated_capacity, zone.estimated_free_spaces + 1)
        zone.parking_status = "available"
        zone.status_reason = "Driver vacated bay on session completion."
        zone.last_updated_at = now
        sync_zone_capacity_and_status(zone)

    db.commit()
    db.refresh(session)
    broadcast_zone_update(zone)
    return _serialize_session(session)


@router.get("/history", response_model=list[SessionOut])
def get_user_parking_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SessionOut]:
    evaluate_session_expiries(db)
    evaluate_vacancy_claim_expiries(db)
    rows = (
        db.scalars(
            select(ParkingSession)
            .options(joinedload(ParkingSession.zone))
            .where(ParkingSession.user_id == current_user.id)
            .order_by(ParkingSession.started_at.desc())
        )
        .unique()
        .all()
    )
    return [_serialize_session(r) for r in rows]


@router.post("/evaluate-expiries")
def run_expiry_evaluation(db: Session = Depends(get_db)) -> dict[str, int]:
    return evaluate_session_expiries(db)
