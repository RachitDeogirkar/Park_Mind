from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import ParkingReport, ParkingSession, ParkingZone, Role, User
from app.services.status_engine import evaluate_session_expiries, mark_stale_zones_unknown


def _login(client: TestClient, email: str, password: str) -> str:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def _get_or_create_second_driver(db: Session) -> User:
    email = "second.driver@parkmind.example.com"
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        return existing
    role = db.scalar(select(Role).where(Role.name == "driver"))
    assert role is not None
    u = User(
        role_id=role.id,
        full_name="Second Driver (SIMULATED)",
        email=email,
        password_hash=hash_password("driver123"),
        vehicle_plate="MH-31-SIM-02",
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def test_restricted_zone_cannot_be_unlocked_by_driver_actions(
    client: TestClient, db_session: Session
) -> None:
    token = _login(client, "driver.demo@parkmind.example.com", "driver123")
    headers = {"Authorization": f"Bearer {token}"}

    restricted = db_session.scalar(
        select(ParkingZone).where(ParkingZone.parking_status == "restricted")
    )
    assert restricted is not None

    # Attempting "I parked here" on restricted zone must fail
    start = client.post(
        "/api/v1/sessions/start",
        headers=headers,
        json={
            "zone_id": restricted.id,
            "vehicle_type": "4-Wheeler",
            "expected_duration_minutes": 30,
        },
    )
    assert start.status_code == 400

    # Attempting "I'm leaving" on restricted zone must fail
    claim = client.post(
        "/api/v1/vacancy-claims",
        headers=headers,
        json={"zone_id": restricted.id},
    )
    assert claim.status_code == 400

    # Reporting available on restricted zone must NOT unlock it
    rep = client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "zone_id": restricted.id,
            "report_type": "available",
            "reported_free_spaces": 10,
            "notes": "Trying to open restricted zone",
        },
    )
    assert rep.status_code == 201
    detail = client.get(f"/api/v1/zones/{restricted.id}").json()
    assert detail["parking_status"] == "restricted"


def test_park_here_leaving_extend_and_durations(
    client: TestClient, db_session: Session
) -> None:
    token = _login(client, "driver.demo@parkmind.example.com", "driver123")
    headers = {"Authorization": f"Bearer {token}"}

    # Create a dedicated 1-bay available zone to verify AVAILABLE -> OCCUPIED -> VACATING_SOON -> AVAILABLE
    zone = ParkingZone(
        zone_code="SIM-TRANS-01",
        zone_name="SIMULATED — Transition Bay 1",
        locality="Sitabuldi",
        latitude=Decimal("21.145000"),
        longitude=Decimal("79.084000"),
        estimated_capacity=1,
        estimated_free_spaces=1,
        parking_status="available",
        legal_verification_status="SIMULATED",
        verification_source="SIMULATED_DEMO",
        is_simulated=True,
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)

    # 1. Start session with 10-minute duration ("I parked here")
    start = client.post(
        "/api/v1/sessions/start",
        headers=headers,
        json={
            "zone_id": zone.id,
            "vehicle_type": "2-Wheeler",
            "expected_duration_minutes": 10,
        },
    )
    assert start.status_code == 201, start.text
    sess = start.json()
    assert sess["expected_duration_minutes"] == 10
    assert sess["status"] == "active"

    # Zone with 1 capacity must now be OCCUPIED
    z_after_park = client.get(f"/api/v1/zones/{zone.id}").json()
    assert z_after_park["parking_status"] == "occupied"
    assert z_after_park["estimated_free_spaces"] == 0

    # 2. Extend parking time (+30 mins)
    ext = client.post(
        f"/api/v1/sessions/{sess['id']}/extend",
        headers=headers,
        json={"additional_minutes": 30},
    )
    assert ext.status_code == 200
    assert ext.json()["expected_duration_minutes"] == 40
    assert ext.json()["status"] == "active"

    # 3. "I'm leaving" -> session leaving & zone VACATING_SOON
    leaving = client.post(
        f"/api/v1/sessions/{sess['id']}/leaving",
        headers=headers,
    )
    assert leaving.status_code == 200
    assert leaving.json()["status"] == "leaving"

    z_after_leaving = client.get(f"/api/v1/zones/{zone.id}").json()
    assert z_after_leaving["parking_status"] == "vacating_soon"

    # 4. End session -> restores free space & AVAILABLE
    ended = client.post(f"/api/v1/sessions/{sess['id']}/end", headers=headers)
    assert ended.status_code == 200
    assert ended.json()["status"] == "completed"

    z_after_end = client.get(f"/api/v1/zones/{zone.id}").json()
    assert z_after_end["parking_status"] == "available"
    assert z_after_end["estimated_free_spaces"] == 1


def test_session_expiry_grace_period_and_unknown_transition(
    client: TestClient, db_session: Session
) -> None:
    token = _login(client, "driver.demo@parkmind.example.com", "driver123")
    headers = {"Authorization": f"Bearer {token}"}

    zone = ParkingZone(
        zone_code="SIM-EXP-01",
        zone_name="SIMULATED — Expiry Rule Zone",
        locality="Manewada",
        latitude=Decimal("21.107000"),
        longitude=Decimal("79.104000"),
        estimated_capacity=5,
        estimated_free_spaces=2,
        parking_status="available",
        legal_verification_status="SIMULATED",
        verification_source="SIMULATED_DEMO",
        is_simulated=True,
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)

    # Start 5-minute session
    res = client.post(
        "/api/v1/sessions/start",
        headers=headers,
        json={
            "zone_id": zone.id,
            "vehicle_type": "4-Wheeler",
            "expected_duration_minutes": 5,
        },
    )
    assert res.status_code == 201
    sess_id = res.json()["id"]
    sess_obj = db_session.get(ParkingSession, sess_id)
    assert sess_obj is not None
    expected_end = sess_obj.expected_end_at

    # Step A: At expected_end + 10 mins -> enters 30-min GRACE_PERIOD
    res_grace = evaluate_session_expiries(
        db_session, now=expected_end + timedelta(minutes=10)
    )
    assert res_grace["entered_grace"] >= 1
    db_session.refresh(sess_obj)
    assert sess_obj.status == "grace_period"

    # Step B: At expected_end + 35 mins (after 30-min grace period) with NO independent evidence ->
    # Session expires AND zone MUST become UNKNOWN (NOT available!)
    res_exp = evaluate_session_expiries(
        db_session, now=expected_end + timedelta(minutes=35)
    )
    assert res_exp["expired"] >= 1
    db_session.refresh(sess_obj)
    db_session.refresh(zone)
    assert sess_obj.status == "expired"
    assert zone.parking_status == "unknown"


def test_session_expiry_with_independent_confirmation_keeps_available(
    client: TestClient, db_session: Session
) -> None:
    token = _login(client, "driver.demo@parkmind.example.com", "driver123")
    headers = {"Authorization": f"Bearer {token}"}
    second_driver = _get_or_create_second_driver(db_session)

    zone = ParkingZone(
        zone_code="SIM-EXP-02",
        zone_name="SIMULATED — Confirmed Vacancy Zone",
        locality="Jaripatka",
        latitude=Decimal("21.182000"),
        longitude=Decimal("79.091000"),
        estimated_capacity=4,
        estimated_free_spaces=2,
        parking_status="available",
        legal_verification_status="SIMULATED",
        verification_source="SIMULATED_DEMO",
        is_simulated=True,
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)

    res = client.post(
        "/api/v1/sessions/start",
        headers=headers,
        json={
            "zone_id": zone.id,
            "vehicle_type": "4-Wheeler",
            "expected_duration_minutes": 10,
        },
    )
    assert res.status_code == 201
    sess_obj = db_session.get(ParkingSession, res.json()["id"])
    assert sess_obj is not None
    expected_end = sess_obj.expected_end_at

    # Independent verified availability report recorded AFTER expected_end
    db_session.add(
        ParkingReport(
            user_id=second_driver.id,
            zone_id=zone.id,
            report_type="available",
            reported_free_spaces=2,
            notes="Verified independent confirmation",
            moderation_status="verified",
            created_at=expected_end + timedelta(minutes=2),
            is_simulated=True,
        )
    )
    db_session.commit()

    evaluate_session_expiries(db_session, now=expected_end + timedelta(minutes=35))
    db_session.refresh(sess_obj)
    db_session.refresh(zone)
    assert sess_obj.status == "expired"
    assert zone.parking_status == "available"


def test_report_conflicts_corroboration_and_stale_transitions(
    client: TestClient, db_session: Session
) -> None:
    driver1_token = _login(client, "driver.demo@parkmind.example.com", "driver123")
    _get_or_create_second_driver(db_session)
    driver2_token = _login(client, "second.driver@parkmind.example.com", "driver123")

    zone = ParkingZone(
        zone_code="SIM-REP-01",
        zone_name="SIMULATED — Conflict & Corroboration Zone",
        locality="Mohan Nagar",
        latitude=Decimal("21.163000"),
        longitude=Decimal("79.085000"),
        estimated_capacity=10,
        estimated_free_spaces=6,
        parking_status="available",
        legal_verification_status="SIMULATED",
        verification_source="SIMULATED_DEMO",
        is_simulated=True,
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)

    # Single occupied report when 6 spaces exist -> conflicting -> UNKNOWN
    r1 = client.post(
        "/api/v1/reports",
        headers={"Authorization": f"Bearer {driver1_token}"},
        json={
            "zone_id": zone.id,
            "report_type": "occupied",
            "notes": "Looks full to first driver",
        },
    )
    assert r1.status_code == 201
    assert client.get(f"/api/v1/zones/{zone.id}").json()["parking_status"] == "unknown"

    # Second independent occupied report -> corroborated -> OCCUPIED
    r2 = client.post(
        "/api/v1/reports",
        headers={"Authorization": f"Bearer {driver2_token}"},
        json={
            "zone_id": zone.id,
            "report_type": "occupied",
            "notes": "Confirmed full by second driver",
        },
    )
    assert r2.status_code == 201
    z_occ = client.get(f"/api/v1/zones/{zone.id}").json()
    assert z_occ["parking_status"] == "occupied"
    assert z_occ["estimated_free_spaces"] == 0

    # Report incorrect information -> UNKNOWN
    r3 = client.post(
        "/api/v1/reports",
        headers={"Authorization": f"Bearer {driver1_token}"},
        json={
            "zone_id": zone.id,
            "report_type": "incorrect_info",
            "notes": "Hours/rate mismatch",
        },
    )
    assert r3.status_code == 201
    assert client.get(f"/api/v1/zones/{zone.id}").json()["parking_status"] == "unknown"

    # Stale telemetry test -> AVAILABLE older than 45 min becomes UNKNOWN
    db_session.expire_all()
    zone.parking_status = "available"
    zone.estimated_free_spaces = 5
    zone.last_updated_at = datetime.now(timezone.utc) - timedelta(minutes=90)
    db_session.commit()

    marked = mark_stale_zones_unknown(db_session, stale_minutes=45)
    assert marked >= 1
    db_session.refresh(zone)
    assert zone.parking_status == "unknown"

