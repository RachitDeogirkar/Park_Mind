from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.security import create_access_token, hash_password, verify_password
from app.database.session import get_db
from app.models import Notification, Role, User
from app.schemas.auth import (
    TokenResponse,
    UserLogin,
    UserProfileOut,
    UserProfileUpdate,
    UserRegister,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _to_user_profile(user: User) -> UserProfileOut:
    return UserProfileOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role.name,
        phone=user.phone,
        vehicle_plate=user.vehicle_plate,
        preferred_vehicle=user.preferred_vehicle,
        preferred_locality=user.preferred_locality,
        is_active=user.is_active,
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_user(payload: UserRegister, db: Session = Depends(get_db)) -> TokenResponse:
    existing = db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    driver_role = db.scalar(select(Role).where(Role.name == "driver"))
    if not driver_role:
        driver_role = Role(name="driver", description="Standard driver role")
        db.add(driver_role)
        db.flush()

    user = User(
        role_id=driver_role.id,
        full_name=payload.full_name,
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        phone=payload.phone,
        vehicle_plate=payload.vehicle_plate,
        preferred_vehicle=payload.preferred_vehicle,
        preferred_locality=payload.preferred_locality,
    )
    db.add(user)
    db.flush()

    db.add(
        Notification(
            user_id=user.id,
            title="Welcome to PARKMIND (SIMULATED)",
            message="Explore simulated Nagpur parking zones across Sitabuldi, Civil Lines, Mohan Nagar, Manewada, and Jaripatka.",
            category="system",
            is_read=False,
            is_simulated=True,
        )
    )
    db.commit()
    db.refresh(user)
    user = db.scalar(select(User).options(joinedload(User.role)).where(User.id == user.id))
    assert user is not None

    token = create_access_token(subject=user.id, role=user.role.name)
    return TokenResponse(access_token=token, user=_to_user_profile(user))


@router.post("/login", response_model=TokenResponse)
def login_user(payload: UserLogin, db: Session = Depends(get_db)) -> TokenResponse:
    user = db.scalar(
        select(User)
        .options(joinedload(User.role))
        .where(User.email == payload.email.lower())
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated",
        )

    token = create_access_token(subject=user.id, role=user.role.name)
    return TokenResponse(access_token=token, user=_to_user_profile(user))


@router.get("/me", response_model=UserProfileOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserProfileOut:
    return _to_user_profile(current_user)


@router.patch("/me", response_model=UserProfileOut)
def update_me(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileOut:
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return _to_user_profile(current_user)
