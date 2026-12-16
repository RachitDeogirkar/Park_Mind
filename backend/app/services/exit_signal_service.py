from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.websocket_manager import ws_manager
from app.models import (
    ParkingSession,
    ParkingZone,
    SavedLocation,
    User,
    VacancyClaim,
    VacancyClaimInterest,
)
from app.schemas.activity import VacancyClaimOut
from app.services.push_service import dispatch_notifications
from app.services.status_engine import is_zone_restricted
from app.services.zone_service import serialize_zone, sync_zone_capacity_and_status

CLAIM_EXPIRY_GRACE_MINUTES = 15


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def serialize_vacancy_claim(
    claim: VacancyClaim,
    current_user_id: Optional[int] = None,
) -> VacancyClaimOut:
    interested_ids = {i.user_id for i in (claim.interests or [])}
    return VacancyClaimOut(
        id=claim.id,
        zone_id=claim.zone_id,
        zone_name=claim.zone.zone_name,
        locality=claim.zone.locality,
        user_id=claim.user_id,
        reporter_name=claim.user.full_name,
        claim_type=claim.claim_type,
        estimated_window_minutes=claim.estimated_window_minutes,
        expected_vacate_at=claim.expected_vacate_at,
        vehicle_type=claim.vehicle_type,
        status=claim.status,
        interested_count=len(interested_ids),
        user_has_interest=(current_user_id in interested_ids)
        if current_user_id is not None
        else False,
        is_simulated=claim.is_simulated,
        created_at=claim.created_at,
    )


def broadcast_zone_update(zone: ParkingZone) -> None:
    dto = serialize_zone(zone)
    ws_manager.broadcast_from_sync(
        "zone.updated",
        dto.model_dump(mode="json"),
        locality=zone.locality,
    )


def _find_nearby_interested_user_ids(
    db: Session,
    zone: ParkingZone,
    exclude_user_id: int,
) -> list[int]:
    locality_users = db.scalars(
        select(User.id).where(
            User.is_active.is_(True),
            User.id != exclude_user_id,
            User.preferred_locality == zone.locality,
        )
    ).all()
    saved_users = db.scalars(
        select(SavedLocation.user_id).where(
            SavedLocation.zone_id == zone.id,
            SavedLocation.user_id != exclude_user_id,
        )
    ).all()
    return sorted(set(locality_users) | set(saved_users))


def create_exit_signal(
    db: Session,
    *,
    user: User,
    zone: ParkingZone,
    estimated_window_minutes: int = 10,
    vehicle_type: str = "4-Wheeler",
    claim_type: str = "leaving_now",
) -> VacancyClaim:
    if is_zone_restricted(zone):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot report leaving in a restricted zone",
        )

    now = datetime.now(timezone.utc)
    expected_vacate = now + timedelta(minutes=estimated_window_minutes)

    claim = VacancyClaim(
        zone_id=zone.id,
        user_id=user.id,
        claim_type=claim_type,
        estimated_window_minutes=estimated_window_minutes,
        expected_vacate_at=expected_vacate,
        vehicle_type=vehicle_type,
        status="active",
        is_simulated=zone.is_simulated,
    )
    db.add(claim)

    # IMPORTANT: Transition to VACATING_SOON without marking free/available yet!
    zone.parking_status = "vacating_soon"
    zone.status_reason = (
        f"Driver reported departure within ~{estimated_window_minutes} min "
        "(not a guaranteed reservation)."
    )
    zone.last_updated_at = now
    db.flush()

    nearby_ids = _find_nearby_interested_user_ids(db, zone, exclude_user_id=user.id)
    dispatch_notifications(
        db,
        nearby_ids,
        title=f"Potential Vacancy in {zone.locality}",
        message=(
            f"A driver at {zone.zone_name} plans to leave in ~{estimated_window_minutes} mins. "
            "Tap to express interest (not a guaranteed reservation)."
        ),
        category="availability",
        is_simulated=zone.is_simulated,
        extra_payload={"zone_id": zone.id, "claim_id": claim.id},
    )

    db.commit()

    loaded = db.scalar(
        select(VacancyClaim)
        .options(
            joinedload(VacancyClaim.zone).joinedload(ParkingZone.capacity_record),
            joinedload(VacancyClaim.zone).joinedload(ParkingZone.predictions),
            joinedload(VacancyClaim.user),
            joinedload(VacancyClaim.interests),
        )
        .where(VacancyClaim.id == claim.id)
    )
    assert loaded is not None

    claim_dto = serialize_vacancy_claim(loaded, current_user_id=None).model_dump(mode="json")
    ws_manager.broadcast_from_sync(
        "vacancy.created",
        claim_dto,
        locality=zone.locality,
    )
    broadcast_zone_update(loaded.zone)
    return loaded


def express_interest_in_claim(
    db: Session,
    *,
    claim_id: int,
    user: User,
) -> VacancyClaim:
    claim = db.scalar(
        select(VacancyClaim)
        .options(
            joinedload(VacancyClaim.zone),
            joinedload(VacancyClaim.user),
            joinedload(VacancyClaim.interests),
        )
        .where(VacancyClaim.id == claim_id)
    )
    if not claim:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vacancy claim not found",
        )
    if claim.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot express interest on {claim.status} vacancy claim",
        )

    existing = db.scalar(
        select(VacancyClaimInterest).where(
            VacancyClaimInterest.claim_id == claim.id,
            VacancyClaimInterest.user_id == user.id,
        )
    )
    if not existing:
        db.add(VacancyClaimInterest(claim_id=claim.id, user_id=user.id))
        if claim.user_id != user.id:
            dispatch_notifications(
                db,
                [claim.user_id],
                title="Driver Interested in Your Spot",
                message=(
                    f"{user.full_name} expressed interest in your potential vacancy at "
                    f"{claim.zone.zone_name}."
                ),
                category="availability",
                is_simulated=claim.is_simulated,
                extra_payload={"zone_id": claim.zone_id, "claim_id": claim.id},
            )
        db.commit()

    refreshed = db.scalar(
        select(VacancyClaim)
        .options(
            joinedload(VacancyClaim.zone),
            joinedload(VacancyClaim.user),
            joinedload(VacancyClaim.interests),
        )
        .where(VacancyClaim.id == claim.id)
    )
    assert refreshed is not None

    dto = serialize_vacancy_claim(refreshed, current_user_id=user.id).model_dump(mode="json")
    ws_manager.broadcast_from_sync(
        "vacancy.interest_updated",
        dto,
        locality=refreshed.zone.locality,
    )
    return refreshed


def cancel_exit_signal(
    db: Session,
    *,
    claim_id: int,
    user: User,
) -> VacancyClaim:
    claim = db.scalar(
        select(VacancyClaim)
        .options(
            joinedload(VacancyClaim.zone).joinedload(ParkingZone.capacity_record),
            joinedload(VacancyClaim.zone).joinedload(ParkingZone.predictions),
            joinedload(VacancyClaim.user),
            joinedload(VacancyClaim.interests),
        )
        .where(VacancyClaim.id == claim_id)
    )
    if not claim:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vacancy claim not found",
        )
    if claim.user_id != user.id and user.role.name not in ("admin", "operator"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the original reporter can cancel this departure report",
        )
    if claim.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel claim in '{claim.status}' status",
        )

    now = datetime.now(timezone.utc)
    claim.status = "cancelled"
    claim.cancelled_at = now

    # Revert any 'leaving' session for this user on this zone back to 'active'
    leaving_sess = db.scalar(
        select(ParkingSession).where(
            ParkingSession.user_id == claim.user_id,
            ParkingSession.zone_id == claim.zone_id,
            ParkingSession.status == "leaving",
        )
    )
    if leaving_sess:
        leaving_sess.status = "active"

    # Check if another active vacancy claim still exists on the zone
    other_active = db.scalar(
        select(VacancyClaim).where(
            VacancyClaim.zone_id == claim.zone_id,
            VacancyClaim.id != claim.id,
            VacancyClaim.status == "active",
        )
    )
    zone = claim.zone
    if not other_active and not is_zone_restricted(zone) and zone.parking_status == "vacating_soon":
        zone.parking_status = "occupied" if zone.estimated_free_spaces <= 0 else "available"
        zone.status_reason = "Departure report cancelled by original driver."
        zone.last_updated_at = now
        sync_zone_capacity_and_status(zone)

    interested_ids = [i.user_id for i in claim.interests if i.user_id != claim.user_id]
    dispatch_notifications(
        db,
        interested_ids,
        title="Departure Report Cancelled",
        message=(
            f"The departing driver at {zone.zone_name} cancelled their exit signal."
        ),
        category="availability",
        is_simulated=claim.is_simulated,
        extra_payload={"zone_id": zone.id, "claim_id": claim.id},
    )

    db.commit()
    db.refresh(claim)

    dto = serialize_vacancy_claim(claim, current_user_id=user.id).model_dump(mode="json")
    ws_manager.broadcast_from_sync("vacancy.cancelled", dto, locality=zone.locality)
    broadcast_zone_update(zone)
    return claim


def confirm_actual_departure(
    db: Session,
    *,
    claim_id: int,
    user: User,
) -> VacancyClaim:
    claim = db.scalar(
        select(VacancyClaim)
        .options(
            joinedload(VacancyClaim.zone).joinedload(ParkingZone.capacity_record),
            joinedload(VacancyClaim.zone).joinedload(ParkingZone.predictions),
            joinedload(VacancyClaim.user),
            joinedload(VacancyClaim.interests),
        )
        .where(VacancyClaim.id == claim_id)
    )
    if not claim:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vacancy claim not found",
        )
    if claim.user_id != user.id and user.role.name not in ("admin", "operator"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the original reporter can confirm departure",
        )
    if claim.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot confirm departure for '{claim.status}' claim",
        )

    now = datetime.now(timezone.utc)
    claim.status = "confirmed_vacated"
    claim.confirmed_at = now

    # Complete any active/leaving session for this user on this zone
    sess = db.scalar(
        select(ParkingSession).where(
            ParkingSession.user_id == claim.user_id,
            ParkingSession.zone_id == claim.zone_id,
            ParkingSession.status.in_(["active", "grace_period", "leaving"]),
        )
    )
    if sess:
        sess.status = "completed"
        sess.ended_at = now

    zone = claim.zone
    if not is_zone_restricted(zone):
        zone.estimated_free_spaces = min(zone.estimated_capacity, zone.estimated_free_spaces + 1)
        zone.parking_status = "available"
        zone.status_reason = "Actual departure confirmed by departing driver."
        zone.last_updated_at = now
        sync_zone_capacity_and_status(zone)

    interested_ids = [i.user_id for i in claim.interests if i.user_id != claim.user_id]
    dispatch_notifications(
        db,
        interested_ids,
        title="Space Confirmed Available",
        message=f"Departing driver confirmed they vacated {zone.zone_name}.",
        category="availability",
        is_simulated=claim.is_simulated,
        extra_payload={"zone_id": zone.id, "claim_id": claim.id},
    )

    db.commit()
    db.refresh(claim)

    dto = serialize_vacancy_claim(claim, current_user_id=user.id).model_dump(mode="json")
    ws_manager.broadcast_from_sync("vacancy.confirmed", dto, locality=zone.locality)
    broadcast_zone_update(zone)
    return claim


def evaluate_vacancy_claim_expiries(
    db: Session,
    now: Optional[datetime] = None,
) -> int:
    current_time = _ensure_utc(now or datetime.now(timezone.utc))
    active_claims = (
        db.scalars(
            select(VacancyClaim)
            .options(
                joinedload(VacancyClaim.zone).joinedload(ParkingZone.capacity_record),
                joinedload(VacancyClaim.zone).joinedload(ParkingZone.predictions),
                joinedload(VacancyClaim.user),
                joinedload(VacancyClaim.interests),
            )
            .where(VacancyClaim.status == "active")
            .execution_options(populate_existing=True)
        )
        .unique()
        .all()
    )

    expired_count = 0
    for claim in active_claims:
        expiry_cutoff = _ensure_utc(claim.expected_vacate_at) + timedelta(
            minutes=CLAIM_EXPIRY_GRACE_MINUTES
        )
        if current_time < expiry_cutoff:
            continue

        claim.status = "expired"
        expired_count += 1

        other_active = db.scalar(
            select(VacancyClaim).where(
                VacancyClaim.zone_id == claim.zone_id,
                VacancyClaim.id != claim.id,
                VacancyClaim.status == "active",
            )
        )
        zone = claim.zone
        if not other_active and not is_zone_restricted(zone) and zone.parking_status == "vacating_soon":
            # Do NOT automatically mark AVAILABLE — set UNKNOWN pending confirmation
            zone.parking_status = "unknown"
            zone.status_reason = (
                "Vacancy claim expired without departure confirmation — needs confirmation."
            )
            zone.last_updated_at = current_time

        interested_ids = [i.user_id for i in claim.interests]
        dispatch_notifications(
            db,
            interested_ids,
            title="Vacancy Signal Expired",
            message=(
                f"Unconfirmed departure window at {zone.zone_name} expired; "
                "zone status set to UNKNOWN."
            ),
            category="availability",
            is_simulated=claim.is_simulated,
            extra_payload={"zone_id": zone.id, "claim_id": claim.id},
        )

        dto = serialize_vacancy_claim(claim).model_dump(mode="json")
        ws_manager.broadcast_from_sync("vacancy.expired", dto, locality=zone.locality)
        broadcast_zone_update(zone)

    if expired_count:
        db.commit()

    return expired_count
