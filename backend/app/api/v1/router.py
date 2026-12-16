from fastapi import APIRouter

from app.api.v1 import (
    admin,
    assistant,
    auth,
    navigation,
    notifications,
    predictions,
    reports,
    saved_locations,
    sessions,
    vacancy_claims,
    voice,
    zones,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(zones.router)
api_router.include_router(predictions.router)
api_router.include_router(sessions.router)
api_router.include_router(reports.router)
api_router.include_router(vacancy_claims.router)
api_router.include_router(saved_locations.router)
api_router.include_router(notifications.router)
api_router.include_router(navigation.router)
api_router.include_router(voice.router)
api_router.include_router(assistant.router)
api_router.include_router(admin.router)
