from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class UserRegister(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    phone: Optional[str] = Field(default=None, max_length=30)
    vehicle_plate: Optional[str] = Field(default=None, max_length=40)
    preferred_vehicle: str = Field(default="4-Wheeler", max_length=20)
    preferred_locality: Optional[str] = Field(default="Sitabuldi", max_length=80)


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserProfileOut(BaseModel):
    id: int
    full_name: str
    email: EmailStr
    role: str
    phone: Optional[str] = None
    vehicle_plate: Optional[str] = None
    preferred_vehicle: str
    preferred_locality: Optional[str] = None
    is_active: bool

    model_config = {"from_attributes": True}


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=30)
    vehicle_plate: Optional[str] = Field(default=None, max_length=40)
    preferred_vehicle: Optional[str] = Field(default=None, max_length=20)
    preferred_locality: Optional[str] = Field(default=None, max_length=80)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfileOut
