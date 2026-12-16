from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_optional_user
from app.database.session import get_db
from app.models import User
from app.schemas.zone import ParkingZoneOut
from app.services.voice_service import interpret_voice_command

router = APIRouter(prefix="/voice", tags=["Multilingual Voice Search"])


class VoiceInterpretRequest(BaseModel):
    transcript: str = Field(min_length=1, max_length=500)
    language: Optional[str] = Field(default=None, max_length=20)


class VoiceInterpretResponse(BaseModel):
    transcript: str
    detected_language: str
    normalized_place: Optional[str] = None
    geocoded_lat: Optional[float] = None
    geocoded_lng: Optional[float] = None
    intent: str
    requires_confirmation: bool
    proposed_action: Optional[str] = None
    spoken_reply: str
    zones: list[ParkingZoneOut]


@router.post("/interpret", response_model=VoiceInterpretResponse)
def interpret_voice(
    payload: VoiceInterpretRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> VoiceInterpretResponse:
    result = interpret_voice_command(
        db,
        transcript=payload.transcript,
        language_hint=payload.language,
        user_id=current_user.id if current_user else None,
    )
    return VoiceInterpretResponse(**result)
