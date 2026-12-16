"""
Notification dispatch service:
- Supports Firebase Cloud Messaging (FCM) push notifications when configured.
- Otherwise creates in-app Notification records and pushes them over WebSockets.
"""

from pathlib import Path
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.websocket_manager import ws_manager
from app.models import Notification


def is_fcm_configured() -> bool:
    settings = get_settings()
    if settings.FCM_SERVER_KEY.strip():
        return True
    cred = settings.FIREBASE_CREDENTIALS_PATH.strip()
    return bool(cred and Path(cred).exists())


def dispatch_notifications(
    db: Session,
    user_ids: Iterable[int],
    *,
    title: str,
    message: str,
    category: str = "availability",
    is_simulated: bool = True,
    extra_payload: Optional[dict] = None,
) -> list[Notification]:
    created: list[Notification] = []
    unique_ids = sorted(set(user_ids))
    if not unique_ids:
        return created

    channel = "fcm_and_in_app" if is_fcm_configured() else "in_app_websocket"

    for uid in unique_ids:
        notif = Notification(
            user_id=uid,
            title=title,
            message=message,
            category=category,
            is_read=False,
            is_simulated=is_simulated,
        )
        db.add(notif)
        created.append(notif)

    db.flush()

    for notif in created:
        ws_manager.broadcast_from_sync(
            "notification.created",
            {
                "id": notif.id,
                "user_id": notif.user_id,
                "title": notif.title,
                "message": notif.message,
                "category": notif.category,
                "is_read": notif.is_read,
                "delivery_channel": channel,
                "created_at": notif.created_at.isoformat() if notif.created_at else None,
                **(extra_payload or {}),
            },
            target_user_ids={notif.user_id},
        )

    return created
