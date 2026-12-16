from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.services.assistant_service import answer_assistant_query

router = APIRouter(prefix="/assistant", tags=["AI Parking Assistant"])


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    user_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    user_lng: Optional[float] = Field(default=None, ge=-180, le=180)
    selected_zone_id: Optional[int] = None


class AssistantChatResponse(BaseModel):
    reply: str
    source: str
    recommended_zone_id: Optional[int] = None
    recommended_zone_name: Optional[str] = None
    grounded_zones_count: int


@router.post("/chat", response_model=AssistantChatResponse)
def chat_with_assistant(
    payload: AssistantChatRequest,
    db: Session = Depends(get_db),
) -> AssistantChatResponse:
    result = answer_assistant_query(
        db,
        message=payload.message,
        user_lat=payload.user_lat,
        user_lng=payload.user_lng,
        selected_zone_id=payload.selected_zone_id,
    )
    return AssistantChatResponse(**result)
