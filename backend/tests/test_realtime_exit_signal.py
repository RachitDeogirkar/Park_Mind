from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import Notification, ParkingZone, Role, User, VacancyClaim
from app.services.exit_signal_service import evaluate_vacancy_claim_expiries


def _login(client: TestClient, email: str, password: str) -> str:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def _ensure_driver(db: Session, email: str, name: str) -> User:
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        return existing
    role = db.scalar(select(Role).where(Role.name == "driver"))
    assert role is not None
    u = User(
        role_id=role.id,
        full_name=name,
        email=email,
        password_hash=hash_password("driver123"),
        vehicle_plate="MH-31-SIM-99",
        preferred_locality="Sitabuldi",
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def test_exit_signal_interest_cancel_and_confirm_flow(
    client: TestClient, db_session: Session
) -> None:
    _ensure_driver(db_session, "second.driver@parkmind.example.com", "Driver Two")
    _ensure_driver(db_session, "third.driver@parkmind.example.com", "Driver Three")

    t1 = _login(client, "driver.demo@parkmind.example.com", "driver123")
    t2 = _login(client, "second.driver@parkmind.example.com", "driver123")
    t3 = _login(client, "third.driver@parkmind.example.com", "driver123")

    zone = ParkingZone(
        zone_code="SIM-EXIT-01",
        zone_name="SIMULATED — Exit Signal Test Zone",
        locality="Sitabuldi",
        latitude=Decimal("21.144100"),
        longitude=Decimal("79.083100"),
        estimated_capacity=5,
        estimated_free_spaces=0,
        parking_status="occupied",
        legal_verification_status="SIMULATED",
        verification_source="SIMULATED_DEMO",
        is_simulated=True,
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)

    # 1. Driver 1 taps "I'm leaving" (10m window)
    c1 = client.post(
        "/api/v1/vacancy-claims",
        headers={"Authorization": f"Bearer {t1}"},
        json={
            "zone_id": zone.id,
            "estimated_window_minutes": 10,
            "vehicle_type": "4-Wheeler",
        },
    )
    assert c1.status_code == 201, c1.text
    claim = c1.json()
    assert claim["estimated_window_minutes"] == 10
    assert "not a guaranteed" in claim["disclaimer"].lower()

    # Zone MUST be VACATING_SOON and free spaces MUST stay 0 (not AVAILABLE yet!)
    z_after = client.get(f"/api/v1/zones/{zone.id}").json()
    assert z_after["parking_status"] == "vacating_soon"
    assert z_after["estimated_free_spaces"] == 0

    # 2. Driver 2 and Driver 3 express interest concurrently
    def send_interest(tok: str) -> int:
        res = client.post(
            f"/api/v1/vacancy-claims/{claim['id']}/interest",
            headers={"Authorization": f"Bearer {tok}"},
        )
        return res.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        codes = list(pool.map(send_interest, [t2, t3]))
    assert codes == [200, 200]

    active_list = client.get(f"/api/v1/vacancy-claims?zone_id={zone.id}").json()
    assert len(active_list) == 1
    assert active_list[0]["interested_count"] == 2

    # 3. Non-owner Driver 2 cannot cancel Driver 1's exit signal
    forbid = client.post(
        f"/api/v1/vacancy-claims/{claim['id']}/cancel",
        headers={"Authorization": f"Bearer {t2}"},
    )
    assert forbid.status_code == 403

    # 4. Owner Driver 1 cancels -> zone reverts to OCCUPIED (0 free spaces)
    cancelled = client.post(
        f"/api/v1/vacancy-claims/{claim['id']}/cancel",
        headers={"Authorization": f"Bearer {t1}"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"

    z_reverted = client.get(f"/api/v1/zones/{zone.id}").json()
    assert z_reverted["parking_status"] == "occupied"
    assert z_reverted["estimated_free_spaces"] == 0

    # 5. New Exit Signal followed by explicit departure confirmation -> becomes AVAILABLE (1 free)
    c2 = client.post(
        "/api/v1/vacancy-claims",
        headers={"Authorization": f"Bearer {t1}"},
        json={"zone_id": zone.id, "estimated_window_minutes": 5},
    ).json()
    confirmed = client.post(
        f"/api/v1/vacancy-claims/{c2['id']}/confirm",
        headers={"Authorization": f"Bearer {t1}"},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "confirmed_vacated"

    z_avail = client.get(f"/api/v1/zones/{zone.id}").json()
    assert z_avail["parking_status"] == "available"
    assert z_avail["estimated_free_spaces"] == 1


def test_expired_vacancy_claim_marks_zone_unknown_not_available(
    client: TestClient, db_session: Session
) -> None:
    t1 = _login(client, "driver.demo@parkmind.example.com", "driver123")
    zone = ParkingZone(
        zone_code="SIM-EXIT-EXP",
        zone_name="SIMULATED — Expired Claim Zone",
        locality="Civil Lines",
        latitude=Decimal("21.154000"),
        longitude=Decimal("79.071000"),
        estimated_capacity=4,
        estimated_free_spaces=0,
        parking_status="occupied",
        legal_verification_status="SIMULATED",
        verification_source="SIMULATED_DEMO",
        is_simulated=True,
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)

    c = client.post(
        "/api/v1/vacancy-claims",
        headers={"Authorization": f"Bearer {t1}"},
        json={"zone_id": zone.id, "estimated_window_minutes": 5},
    ).json()
    claim_obj = db_session.get(VacancyClaim, c["id"])
    assert claim_obj is not None

    # Advance clock past expected_vacate_at + 15m grace window without confirmation
    db_session.expire_all()
    expired_n = evaluate_vacancy_claim_expiries(
        db_session,
        now=datetime.now(timezone.utc) + timedelta(minutes=25),
    )
    assert expired_n >= 1
    db_session.refresh(claim_obj)
    db_session.refresh(zone)
    assert claim_obj.status == "expired"
    assert zone.parking_status == "unknown"
    assert zone.estimated_free_spaces == 0


def test_websocket_realtime_broadcasts_and_disconnect_resilience(
    client: TestClient, db_session: Session
) -> None:
    t1 = _login(client, "driver.demo@parkmind.example.com", "driver123")
    zone = db_session.scalar(
        select(ParkingZone).where(ParkingZone.parking_status == "available")
    )
    assert zone is not None

    with client.websocket_connect(f"/ws/live?token={t1}") as ws1:
        connected_msg = ws1.receive_json()
        assert connected_msg["event"] == "ws.connected"

        # Ping/pong check
        ws1.send_json({"type": "ping"})
        assert ws1.receive_json()["event"] == "pong"

        # Open a second client and abruptly close it to test disconnected-client cleanup
        with client.websocket_connect("/ws/live") as ws2:
            assert ws2.receive_json()["event"] == "ws.connected"

        # Now trigger a report & exit signal while ws2 is closed and ws1 is active
        rep = client.post(
            "/api/v1/reports",
            headers={"Authorization": f"Bearer {t1}"},
            json={
                "zone_id": zone.id,
                "report_type": "availability_update",
                "reported_free_spaces": 8,
                "notes": "Live WebSocket broadcast check",
            },
        )
        assert rep.status_code == 201

        events_seen = [ws1.receive_json()["event"] for _ in range(2)]
        assert "report.created" in events_seen
        assert "zone.updated" in events_seen

        # Trigger Exit Signal and confirm ws1 receives vacancy.created
        claim = client.post(
            "/api/v1/vacancy-claims",
            headers={"Authorization": f"Bearer {t1}"},
            json={"zone_id": zone.id, "estimated_window_minutes": 10},
        )
        assert claim.status_code == 201

        exit_events = [ws1.receive_json()["event"] for _ in range(2)]
        assert "vacancy.created" in exit_events
        assert "zone.updated" in exit_events


def test_concurrent_conflicting_reports_resolve_safely(
    client: TestClient, db_session: Session
) -> None:
    _ensure_driver(db_session, "second.driver@parkmind.example.com", "Driver Two")
    _ensure_driver(db_session, "third.driver@parkmind.example.com", "Driver Three")

    t1 = _login(client, "driver.demo@parkmind.example.com", "driver123")
    t2 = _login(client, "second.driver@parkmind.example.com", "driver123")
    t3 = _login(client, "third.driver@parkmind.example.com", "driver123")

    zone = ParkingZone(
        zone_code="SIM-CONC-01",
        zone_name="SIMULATED — Concurrent Conflict Zone",
        locality="Manewada",
        latitude=Decimal("21.106000"),
        longitude=Decimal("79.103000"),
        estimated_capacity=10,
        estimated_free_spaces=5,
        parking_status="available",
        legal_verification_status="SIMULATED",
        verification_source="SIMULATED_DEMO",
        is_simulated=True,
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)

    # Two independent occupied reports + one available report -> conflict!
    def post_report(args: tuple[str, str]) -> int:
        tok, rtype = args
        r = client.post(
            "/api/v1/reports",
            headers={"Authorization": f"Bearer {tok}"},
            json={
                "zone_id": zone.id,
                "report_type": rtype,
                "reported_free_spaces": 4 if rtype == "available" else 0,
                "notes": f"Concurrent {rtype}",
            },
        )
        return r.status_code

    with ThreadPoolExecutor(max_workers=3) as pool:
        statuses = list(
            pool.map(post_report, [(t1, "occupied"), (t2, "occupied"), (t3, "available")])
        )
    assert statuses == [201, 201, 201]

    # Verify in-app notifications fallback works cleanly when FCM is not configured
    notifs = db_session.scalars(select(Notification)).all()
    assert len(notifs) > 0
