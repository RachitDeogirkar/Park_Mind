from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_optional_user
from app.database.session import get_db
from app.models import ParkingZone, User, VacancyClaim
from app.schemas.activity import VacancyClaimCreate, VacancyClaimOut
from app.services.exit_signal_service import (
    cancel_exit_signal,
    confirm_actual_departure,
    create_exit_signal,
    evaluate_vacancy_claim_expiries,
    express_interest_in_claim,
    serialize_vacancy_claim,
)

router = APIRouter(prefix="/vacancy-claims", tags=["Exit Signal Network"])


@router.get("", response_model=list[VacancyClaimOut])
def list_active_vacancy_claims(
    zone_id: Optional[int] = Query(default=None),
    include_inactive: bool = Query(default=False),
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> list[VacancyClaimOut]:
    evaluate_vacancy_claim_expiries(db)
    stmt = select(VacancyClaim).options(
        joinedload(VacancyClaim.zone),
        joinedload(VacancyClaim.user),
        joinedload(VacancyClaim.interests),
    )
    if zone_id is not None:
        stmt = stmt.where(VacancyClaim.zone_id == zone_id)
    if not include_inactive:
        stmt = stmt.where(VacancyClaim.status == "active")

    rows = db.scalars(stmt.order_by(VacancyClaim.created_at.desc())).unique().all()
    uid = current_user.id if current_user else None
    return [serialize_vacancy_claim(r, current_user_id=uid) for r in rows]


@router.post("", response_model=VacancyClaimOut, status_code=status.HTTP_201_CREATED)
def create_vacancy_claim(
    payload: VacancyClaimCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VacancyClaimOut:
    zone = db.scalar(select(ParkingZone).where(ParkingZone.id == payload.zone_id))
    if not zone:
        from fastapi import HTTPException

        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found")

    claim = create_exit_signal(
        db,
        user=current_user,
        zone=zone,
        estimated_window_minutes=payload.estimated_window_minutes,
        vehicle_type=payload.vehicle_type,
        claim_type=payload.claim_type,
    )
    return serialize_vacancy_claim(claim, current_user_id=current_user.id)


@router.post("/{claim_id}/interest", response_model=VacancyClaimOut)
def express_interest(
    claim_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VacancyClaimOut:
    claim = express_interest_in_claim(db, claim_id=claim_id, user=current_user)
    return serialize_vacancy_claim(claim, current_user_id=current_user.id)


@router.post("/{claim_id}/cancel", response_model=VacancyClaimOut)
def cancel_vacancy_claim(
    claim_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VacancyClaimOut:
    claim = cancel_exit_signal(db, claim_id=claim_id, user=current_user)
    return serialize_vacancy_claim(claim, current_user_id=current_user.id)


@router.post("/{claim_id}/confirm", response_model=VacancyClaimOut)
def confirm_vacancy_claim(
    claim_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VacancyClaimOut:
    claim = confirm_actual_departure(db, claim_id=claim_id, user=current_user)
    return serialize_vacancy_claim(claim, current_user_id=current_user.id)


@router.post("/evaluate-expiries")
def run_vacancy_claim_expiry_check(db: Session = Depends(get_db)) -> dict[str, int]:
    return {"expired_claims": evaluate_vacancy_claim_expiries(db)}
