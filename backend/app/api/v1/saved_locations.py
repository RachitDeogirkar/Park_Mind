from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database.session import get_db
from app.models import ParkingZone, SavedLocation, User
from app.schemas.activity import SavedLocationCreate, SavedLocationOut

router = APIRouter(prefix="/saved-locations", tags=["Saved Locations"])


@router.get("", response_model=list[SavedLocationOut])
def list_saved_locations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SavedLocationOut]:
    rows = db.scalars(
        select(SavedLocation)
        .where(SavedLocation.user_id == current_user.id)
        .order_by(SavedLocation.created_at.desc())
    ).all()
    return [SavedLocationOut.model_validate(r) for r in rows]


@router.post("", response_model=SavedLocationOut, status_code=status.HTTP_201_CREATED)
def save_favourite_location(
    payload: SavedLocationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SavedLocationOut:
    if payload.zone_id is not None:
        zone = db.scalar(select(ParkingZone).where(ParkingZone.id == payload.zone_id))
        if not zone:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced zone not found",
            )
        existing = db.scalar(
            select(SavedLocation).where(
                SavedLocation.user_id == current_user.id,
                SavedLocation.zone_id == payload.zone_id,
            )
        )
        if existing:
            return SavedLocationOut.model_validate(existing)

    item = SavedLocation(
        user_id=current_user.id,
        zone_id=payload.zone_id,
        label=payload.label,
        locality=payload.locality,
        latitude=payload.latitude,
        longitude=payload.longitude,
        notes=payload.notes,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return SavedLocationOut.model_validate(item)


@router.delete("/{saved_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_saved_location(
    saved_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    item = db.scalar(
        select(SavedLocation).where(
            SavedLocation.id == saved_id,
            SavedLocation.user_id == current_user.id,
        )
    )
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Saved location not found",
        )
    db.delete(item)
    db.commit()
