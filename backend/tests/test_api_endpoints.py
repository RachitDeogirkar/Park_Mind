from fastapi.testclient import TestClient


def _login(client: TestClient, email: str, password: str) -> str:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_health_endpoint(client: TestClient) -> None:
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["service"] == "PARKMIND"
    assert body["simulated_demo_mode"] is True


def test_register_login_and_profile(client: TestClient) -> None:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Test Driver Nagpur",
            "email": "new.driver@parkmind.example.com",
            "password": "strongpassword123",
            "vehicle_plate": "MH-31-TEST-99",
            "preferred_vehicle": "2-Wheeler",
            "preferred_locality": "Manewada",
        },
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    assert reg.json()["user"]["role"] == "driver"

    dup = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Duplicate",
            "email": "new.driver@parkmind.example.com",
            "password": "strongpassword123",
        },
    )
    assert dup.status_code == 409

    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "new.driver@parkmind.example.com"

    upd = client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"preferred_locality": "Civil Lines"},
    )
    assert upd.status_code == 200
    assert upd.json()["preferred_locality"] == "Civil Lines"


def test_zones_list_search_and_details(client: TestClient) -> None:
    res = client.get("/api/v1/zones")
    assert res.status_code == 200
    zones = res.json()
    assert len(zones) >= 8
    for z in zones:
        assert z["is_simulated"] is True
        assert z["legal_verification_status"] in ("SIMULATED", "RESTRICTED_UNVERIFIED")

    search = client.get("/api/v1/zones/search?q=Sitabuldi")
    assert search.status_code == 200
    assert any(z["locality"] == "Sitabuldi" for z in search.json())

    zone_id = zones[0]["id"]
    detail = client.get(f"/api/v1/zones/{zone_id}")
    assert detail.status_code == 200
    d = detail.json()
    assert d["capacity_record"] is not None
    assert len(d["restrictions"]) >= 1
    assert d["latest_prediction"] is not None

    missing = client.get("/api/v1/zones/999999")
    assert missing.status_code == 404


def test_sessions_reports_saved_and_notifications(client: TestClient) -> None:
    token = _login(client, "driver.demo@parkmind.example.com", "driver123")
    headers = {"Authorization": f"Bearer {token}"}

    zones = client.get("/api/v1/zones?status=available").json()
    target = zones[0]
    initial_free = target["estimated_free_spaces"]

    start = client.post(
        "/api/v1/sessions/start",
        headers=headers,
        json={"zone_id": target["id"], "vehicle_type": "4-Wheeler"},
    )
    assert start.status_code == 201, start.text
    session_id = start.json()["id"]

    after_start = client.get(f"/api/v1/zones/{target['id']}").json()
    assert after_start["estimated_free_spaces"] == initial_free - 1

    end = client.post(f"/api/v1/sessions/{session_id}/end", headers=headers)
    assert end.status_code == 200
    assert end.json()["status"] == "completed"

    history = client.get("/api/v1/sessions/history", headers=headers)
    assert history.status_code == 200
    assert any(s["id"] == session_id for s in history.json())

    # Report & Vacancy Claim
    rep = client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "zone_id": target["id"],
            "report_type": "availability_update",
            "reported_free_spaces": 12,
            "notes": "SIMULATED pytest report",
        },
    )
    assert rep.status_code == 201
    assert rep.json()["moderation_status"] == "pending"

    claim = client.post(
        "/api/v1/vacancy-claims",
        headers=headers,
        json={"zone_id": target["id"], "claim_type": "vacating_in_5m"},
    )
    assert claim.status_code == 201

    # Saved locations
    saved = client.post(
        "/api/v1/saved-locations",
        headers=headers,
        json={
            "zone_id": target["id"],
            "label": "My Test Saved Spot",
            "locality": target["locality"],
            "latitude": target["latitude"],
            "longitude": target["longitude"],
        },
    )
    assert saved.status_code == 201
    saved_id = saved.json()["id"]

    saved_list = client.get("/api/v1/saved-locations", headers=headers)
    assert saved_list.status_code == 200
    assert any(item["id"] == saved_id for item in saved_list.json())

    del_saved = client.delete(f"/api/v1/saved-locations/{saved_id}", headers=headers)
    assert del_saved.status_code == 204

    # Notifications & Emergency Resources
    notifs = client.get("/api/v1/notifications", headers=headers)
    assert notifs.status_code == 200
    assert len(notifs.json()) >= 1
    notif_id = notifs.json()[0]["id"]
    mark = client.patch(f"/api/v1/notifications/{notif_id}/read", headers=headers)
    assert mark.status_code == 200
    assert mark.json()["is_read"] is True

    emg = client.get("/api/v1/emergency-resources")
    assert emg.status_code == 200
    assert all(e["contact_placeholder"] == "UNCONFIGURED_PLACEHOLDER" for e in emg.json())


def test_rbac_and_admin_endpoints(client: TestClient) -> None:
    driver_token = _login(client, "driver.demo@parkmind.example.com", "driver123")
    driver_headers = {"Authorization": f"Bearer {driver_token}"}

    # Driver must be blocked from admin endpoints
    assert (
        client.get("/api/v1/admin/analytics/overview", headers=driver_headers).status_code
        == 403
    )

    admin_token = _login(client, "admin.demo@parkmind.example.com", "admin123")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # Create simulated zone
    created = client.post(
        "/api/v1/admin/zones",
        headers=admin_headers,
        json={
            "zone_code": "SIM-TEST-900",
            "zone_name": "SIMULATED — Pytest Sitabuldi Lot",
            "locality": "Sitabuldi",
            "latitude": 21.145,
            "longitude": 79.084,
            "estimated_capacity": 40,
            "estimated_free_spaces": 28,
            "parking_status": "available",
            "legal_verification_status": "SIMULATED",
            "is_simulated": True,
        },
    )
    assert created.status_code == 201, created.text
    new_zone_id = created.json()["id"]

    # Update zone free spaces -> remains available while > 0
    patched = client.patch(
        f"/api/v1/admin/zones/{new_zone_id}",
        headers=admin_headers,
        json={"estimated_free_spaces": 3},
    )
    assert patched.status_code == 200
    assert patched.json()["parking_status"] == "available"

    # Moderate reports
    reps = client.get("/api/v1/admin/reports", headers=admin_headers)
    assert reps.status_code == 200
    pending = [r for r in reps.json() if r["moderation_status"] == "pending"]
    if pending:
        rev = client.patch(
            f"/api/v1/admin/reports/{pending[0]['id']}/review",
            headers=admin_headers,
            json={"decision": "verified"},
        )
        assert rev.status_code == 200
        assert rev.json()["moderation_status"] == "verified"

    # Admin Analytics & Audit Logs
    ov = client.get("/api/v1/admin/analytics/overview", headers=admin_headers)
    assert ov.status_code == 200
    assert ov.json()["is_simulated_dataset"] is True

    occ = client.get("/api/v1/admin/analytics/occupancy", headers=admin_headers)
    assert occ.status_code == 200
    assert len(occ.json()["hourly_demand"]) > 0

    preds = client.get("/api/v1/admin/analytics/predictions", headers=admin_headers)
    assert preds.status_code == 200
    assert preds.json()["simulated_r2"] > 0

    logs = client.get("/api/v1/admin/audit-logs", headers=admin_headers)
    assert logs.status_code == 200
    assert len(logs.json()) >= 1

    # Delete created zone
    deleted = client.delete(f"/api/v1/admin/zones/{new_zone_id}", headers=admin_headers)
    assert deleted.status_code == 204
