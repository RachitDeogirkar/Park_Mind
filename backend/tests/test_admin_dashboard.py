from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import ParkingZone


def _login(client: TestClient, email: str, password: str) -> str:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_admin_rbac_blocks_unauthenticated_and_driver_users(client: TestClient) -> None:
    admin_urls = [
        ("GET", "/api/v1/admin/analytics/overview"),
        ("GET", "/api/v1/admin/analytics/occupancy"),
        ("GET", "/api/v1/admin/analytics/predictions"),
        ("GET", "/api/v1/admin/reports"),
        ("GET", "/api/v1/admin/audit-logs"),
    ]
    for method, url in admin_urls:
        assert client.request(method, url).status_code == 401

    driver_tok = _login(client, "driver.demo@parkmind.example.com", "driver123")
    driver_headers = {"Authorization": f"Bearer {driver_tok}"}
    for method, url in admin_urls:
        assert client.request(method, url, headers=driver_headers).status_code == 403


def test_admin_overview_zone_edit_moderation_and_analytics(
    client: TestClient, db_session: Session
) -> None:
    admin_tok = _login(client, "admin.demo@parkmind.example.com", "admin123")
    admin_headers = {"Authorization": f"Bearer {admin_tok}"}

    driver_tok = _login(client, "driver.demo@parkmind.example.com", "driver123")
    driver_headers = {"Authorization": f"Bearer {driver_tok}"}

    # 1. Overview contains all required fields
    ov = client.get("/api/v1/admin/analytics/overview", headers=admin_headers)
    assert ov.status_code == 200
    ov_data = ov.json()
    for field in (
        "total_zones",
        "total_capacity",
        "total_free_spaces",
        "total_occupied_spaces",
        "unknown_status_zones",
        "active_sessions",
        "recent_reports",
        "high_demand_localities",
    ):
        assert field in ov_data

    # 2. Create & Edit zone (capacity, entrance coords, vehicle type, hours, restriction, verify/unverify)
    z_create = client.post(
        "/api/v1/admin/zones",
        headers=admin_headers,
        json={
            "zone_code": "SIM-ADM-TEST",
            "zone_name": "SIMULATED — Admin Edit Zone",
            "locality": "Sitabuldi",
            "latitude": 21.145,
            "longitude": 79.083,
            "estimated_capacity": 50,
            "estimated_free_spaces": 25,
            "legal_verification_status": "pending_review",
            "is_simulated": True,
        },
    )
    assert z_create.status_code == 201, z_create.text
    zid = z_create.json()["id"]

    z_edit = client.patch(
        f"/api/v1/admin/zones/{zid}",
        headers=admin_headers,
        json={
            "estimated_capacity": 60,
            "estimated_free_spaces": 10,
            "safe_entrance_lat": 21.1452,
            "safe_entrance_lng": 79.0831,
            "vehicle_type": "four_wheeler",
            "permitted_hours": "08:00 - 20:00 (SIMULATED)",
            "legal_verification_status": "SIMULATED",
            "restriction_description": "SIMULATED — No commercial trucks",
        },
    )
    assert z_edit.status_code == 200, z_edit.text
    edited = z_edit.json()
    assert edited["estimated_capacity"] == 60
    assert edited["vehicle_type"] == "four_wheeler"
    assert edited["safe_entrance_lat"] == 21.1452
    assert edited["restriction_summary"] == "SIMULATED — No commercial trucks"

    # 3. Conflicting report detection & moderation reason + audit log
    conflict_zone = ParkingZone(
        zone_code="SIM-CONF-ADM",
        zone_name="SIMULATED — Conflict Moderation Zone",
        locality="Civil Lines",
        latitude=Decimal("21.153000"),
        longitude=Decimal("79.071000"),
        estimated_capacity=10,
        estimated_free_spaces=5,
        parking_status="available",
        legal_verification_status="SIMULATED",
        verification_source="SIMULATED_DEMO",
        is_simulated=True,
    )
    db_session.add(conflict_zone)
    db_session.commit()
    db_session.refresh(conflict_zone)

    client.post(
        "/api/v1/reports",
        headers=driver_headers,
        json={
            "zone_id": conflict_zone.id,
            "report_type": "occupied",
            "notes": "Conflicting report 1",
        },
    )
    rep2 = client.post(
        "/api/v1/reports",
        headers=driver_headers,
        json={
            "zone_id": conflict_zone.id,
            "report_type": "available",
            "reported_free_spaces": 4,
            "notes": "Conflicting report 2",
        },
    ).json()

    conflicts = client.get(
        "/api/v1/admin/reports?conflicting_only=true", headers=admin_headers
    )
    assert conflicts.status_code == 200
    assert any(r["zone_id"] == conflict_zone.id and r["has_conflict"] for r in conflicts.json())

    rev = client.patch(
        f"/api/v1/admin/reports/{rep2['id']}/review",
        headers=admin_headers,
        json={
            "decision": "verified",
            "moderation_reason": "Field verification confirmed 4 open bays",
        },
    )
    assert rev.status_code == 200
    assert rev.json()["moderation_reason"] == "Field verification confirmed 4 open bays"

    # 4. Analytics & Decision Support (advisory only)
    occ = client.get("/api/v1/admin/analytics/occupancy", headers=admin_headers)
    assert occ.status_code == 200
    occ_data = occ.json()
    assert len(occ_data["zone_utilization"]) >= 1
    assert len(occ_data["report_volume"]) >= 1
    assert "fresh_lt_15m" in occ_data["freshness_summary"]
    assert len(occ_data["decision_support"]) >= 1
    for rec in occ_data["decision_support"]:
        assert "not an automatic enforcement" in rec["advisory_note"].lower()

    logs = client.get("/api/v1/admin/audit-logs", headers=admin_headers).json()
    assert any(l["action"] == "REVIEW_REPORT_VERIFIED" for l in logs)

    # Cleanup test zone
    client.delete(f"/api/v1/admin/zones/{zid}", headers=admin_headers)
