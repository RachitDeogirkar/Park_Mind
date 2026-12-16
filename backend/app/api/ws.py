from typing import Optional

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from jwt import PyJWTError
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.security import decode_access_token
from app.core.websocket_manager import ws_manager
from app.database.session import get_db
from app.models import User

router = APIRouter(tags=["WebSockets"])


@router.websocket("/ws/live")
async def websocket_live_feed(
    websocket: WebSocket,
    token: Optional[str] = Query(default=None),
    locality: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> None:
    user_id: Optional[int] = None
    role = "guest"

    if token:
        try:
            payload = decode_access_token(token)
            parsed_id = int(payload.get("sub", ""))
            user = db.scalar(
                select(User).options(joinedload(User.role)).where(User.id == parsed_id)
            )
            if user and user.is_active:
                user_id = user.id
                role = user.role.name
        except (PyJWTError, ValueError):
            pass

    clean_locality = locality if locality and locality.lower() != "all" else None
    conn = await ws_manager.connect(
        websocket,
        user_id=user_id,
        role=role,
        locality=clean_locality,
    )

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            if msg_type == "ping":
                await ws_manager._safe_send(conn, {"event": "pong", "payload": {}})
            elif msg_type == "subscribe":
                ws_manager.update_subscription(conn, data.get("locality"))
                await ws_manager._safe_send(
                    conn,
                    {
                        "event": "ws.subscribed",
                        "payload": {"locality": conn.locality},
                    },
                )
    except WebSocketDisconnect:
        ws_manager.disconnect(conn)
    except Exception:
        ws_manager.disconnect(conn)
