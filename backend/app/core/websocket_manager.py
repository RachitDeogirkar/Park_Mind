import asyncio
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import WebSocket


@dataclass
class ClientConnection:
    websocket: WebSocket
    user_id: Optional[int] = None
    role: str = "guest"
    locality: Optional[str] = None
    connected_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


class WebSocketManager:
    """
    Manages live WebSocket clients and broadcasts real-time zone, vacancy,
    report, and notification events while pruning disconnected sockets.
    """

    def __init__(self) -> None:
        self._connections: list[ClientConnection] = []
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def set_event_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    @property
    def active_count(self) -> int:
        return len(self._connections)

    async def connect(
        self,
        websocket: WebSocket,
        user_id: Optional[int] = None,
        role: str = "guest",
        locality: Optional[str] = None,
    ) -> ClientConnection:
        await websocket.accept()
        self._loop = asyncio.get_running_loop()
        conn = ClientConnection(
            websocket=websocket,
            user_id=user_id,
            role=role,
            locality=locality,
        )
        self._connections.append(conn)
        await self._safe_send(
            conn,
            {
                "event": "ws.connected",
                "payload": {
                    "role": role,
                    "locality": locality,
                    "active_clients": len(self._connections),
                },
                "timestamp": datetime.now(timezone.utc).isoformat(),
            },
        )
        return conn

    def disconnect(self, conn: ClientConnection) -> None:
        if conn in self._connections:
            self._connections.remove(conn)

    def update_subscription(
        self, conn: ClientConnection, locality: Optional[str]
    ) -> None:
        conn.locality = locality if locality and locality.lower() != "all" else None

    async def _safe_send(self, conn: ClientConnection, message: dict[str, Any]) -> bool:
        try:
            await conn.websocket.send_json(message)
            return True
        except Exception:
            self.disconnect(conn)
            return False

    async def broadcast(
        self,
        event: str,
        payload: dict[str, Any],
        *,
        locality: Optional[str] = None,
        target_user_ids: Optional[set[int]] = None,
        roles: Optional[set[str]] = None,
    ) -> int:
        if not self._connections:
            return 0

        envelope = {
            "event": event,
            "payload": payload,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

        delivered = 0
        for conn in list(self._connections):
            if target_user_ids is not None and conn.user_id not in target_user_ids:
                continue
            if roles is not None and conn.role not in roles:
                continue
            if (
                locality
                and conn.locality
                and conn.locality.lower() != locality.lower()
            ):
                continue

            if await self._safe_send(conn, envelope):
                delivered += 1
        return delivered

    def broadcast_from_sync(
        self,
        event: str,
        payload: dict[str, Any],
        *,
        locality: Optional[str] = None,
        target_user_ids: Optional[set[int]] = None,
        roles: Optional[set[str]] = None,
    ) -> None:
        if not self._connections or self._loop is None or self._loop.is_closed():
            return
        try:
            running_loop = asyncio.get_running_loop()
        except RuntimeError:
            running_loop = None

        coro = self.broadcast(
            event,
            payload,
            locality=locality,
            target_user_ids=target_user_ids,
            roles=roles,
        )
        if running_loop is self._loop:
            self._loop.create_task(coro)
        else:
            asyncio.run_coroutine_threadsafe(coro, self._loop)


ws_manager = WebSocketManager()
