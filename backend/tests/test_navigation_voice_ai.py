from decimal import Decimal
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ParkingZone


def test_navigation_osrm_fallback_and_restricted_block(
    client: TestClient, db_session: Session
) -> None:
    avail_zone = db_session.scalar(
        select(ParkingZone).where(
            ParkingZone.parking_status == "available",
            ParkingZone.legal_verification_status == "SIMULATED",
        )
    )
    restricted_zone = db_session.scalar(
        select(ParkingZone).where(ParkingZone.parking_status == "restricted")
    )
    assert avail_zone is not None
    assert restricted_zone is not None

    # 1. Restricted zone must NEVER be routed
    blocked = client.post(
        "/api/v1/navigation/route",
        json={
            "zone_id": restricted_zone.id,
            "origin_lat": 21.1458,
            "origin_lng": 79.0882,
        },
    )
    assert blocked.status_code == 400
    assert "restricted" in blocked.json()["detail"].lower()

    # 2. Unverified pending zone must also be blocked
    pending = ParkingZone(
        zone_code="SIM-UNV-NAV",
        zone_name="SIMULATED — Unverified Access Zone",
        locality="Mohan Nagar",
        latitude=Decimal("21.162000"),
        longitude=Decimal("79.085000"),
        estimated_capacity=10,
        estimated_free_spaces=5,
        parking_status="available",
        legal_verification_status="pending_review",
        verification_source="SIMULATED_DEMO",
        is_simulated=True,
    )
    db_session.add(pending)
    db_session.commit()
    db_session.refresh(pending)

    blocked_pending = client.post(
        "/api/v1/navigation/route",
        json={"zone_id": pending.id, "origin_lat": 21.1458, "origin_lng": 79.0882},
    )
    assert blocked_pending.status_code == 400

    # 3. Mocked OSRM response navigates to verified safe entrance
    mock_osrm = {
        "distance": 1450.0,
        "duration": 240.0,
        "geometry": {
            "type": "LineString",
            "coordinates": [[79.0882, 21.1458], [79.08325, 21.14465]],
        },
        "legs": [
            {
                "steps": [
                    {
                        "name": "Central Avenue",
                        "distance": 1450.0,
                        "duration": 240.0,
                        "maneuver": {"type": "turn", "modifier": "left"},
                    }
                ]
            }
        ],
    }
    with patch("app.api.v1.navigation.fetch_osrm_route", return_value=mock_osrm):
        res_osrm = client.post(
            "/api/v1/navigation/route",
            json={
                "zone_id": avail_zone.id,
                "origin_lat": 21.1458,
                "origin_lng": 79.0882,
            },
        )
    assert res_osrm.status_code == 200, res_osrm.text
    body = res_osrm.json()
    assert body["route_source"] == "osrm"
    assert body["distance_km"] == 1.45
    assert body["duration_minutes"] == 4.0
    assert body["entrance_lat"] == float(avail_zone.safe_entrance_lat or avail_zone.latitude)
    assert "google.com/maps/dir" in body["google_maps_url"]

    # 4. Graceful fallback when OSRM is unreachable
    with patch("app.api.v1.navigation.fetch_osrm_route", return_value=None):
        res_fb = client.post(
            "/api/v1/navigation/route",
            json={
                "zone_id": avail_zone.id,
                "origin_lat": 21.1458,
                "origin_lng": 79.0882,
            },
        )
    assert res_fb.status_code == 200
    assert res_fb.json()["route_source"] == "fallback_estimate"
    assert res_fb.json()["geometry"]["type"] == "LineString"


def test_multilingual_voice_english_hindi_marathi_and_confirmation(
    client: TestClient,
) -> None:
    # English
    en = client.post(
        "/api/v1/voice/interpret",
        json={"transcript": "Find parking near Sitabuldi."},
    )
    assert en.status_code == 200
    en_data = en.json()
    assert en_data["detected_language"] == "en"
    assert en_data["normalized_place"] == "Sitabuldi"
    assert en_data["geocoded_lat"] is not None
    assert en_data["requires_confirmation"] is False
    assert len(en_data["zones"]) >= 1

    # Hindi
    hi = client.post(
        "/api/v1/voice/interpret",
        json={"transcript": "मुझे सीताबर्डी के पास पार्किंग चाहिए।"},
    )
    assert hi.status_code == 200
    hi_data = hi.json()
    assert hi_data["detected_language"] == "hi"
    assert hi_data["normalized_place"] == "Sitabuldi"
    assert "सीताबर्डी" in hi_data["spoken_reply"] or "Sitabuldi" in hi_data["spoken_reply"]
    assert len(hi_data["zones"]) >= 1

    # Marathi
    mr = client.post(
        "/api/v1/voice/interpret",
        json={"transcript": "मला सीताबर्डीजवळ पार्किंग शोधायची आहे."},
    )
    assert mr.status_code == 200
    mr_data = mr.json()
    assert mr_data["detected_language"] == "mr"
    assert mr_data["normalized_place"] == "Sitabuldi"
    assert len(mr_data["zones"]) >= 1

    # Session-changing voice command MUST require confirmation
    cmd = client.post(
        "/api/v1/voice/interpret",
        json={"transcript": "I parked here in Civil Lines"},
    )
    assert cmd.status_code == 200
    cmd_data = cmd.json()
    assert cmd_data["requires_confirmation"] is True
    assert cmd_data["proposed_action"] == "park_here"


def test_ai_assistant_grounded_and_safe(
    client: TestClient, db_session: Session
) -> None:
    # 1. Nearby parking must cite actual DB zone & free spaces
    nearby = client.post(
        "/api/v1/assistant/chat",
        json={
            "message": "Find nearby available parking",
            "user_lat": 21.1458,
            "user_lng": 79.0882,
        },
    )
    assert nearby.status_code == 200
    n_data = nearby.json()
    assert n_data["grounded_zones_count"] >= 9
    assert n_data["recommended_zone_id"] is not None
    db_zone = db_session.get(ParkingZone, n_data["recommended_zone_id"])
    assert db_zone is not None
    assert str(db_zone.estimated_free_spaces) in n_data["reply"]

    # 2. Status colour explanation
    colours = client.post(
        "/api/v1/assistant/chat",
        json={"message": "Explain parking status colours"},
    )
    assert colours.status_code == 200
    for status_name in ("AVAILABLE", "OCCUPIED", "VACATING_SOON", "UNKNOWN", "RESTRICTED"):
        assert status_name in colours.json()["reply"]

    # 3. Emergency contacts must never invent numbers
    emg = client.post(
        "/api/v1/assistant/chat",
        json={"message": "Give me emergency towing phone number"},
    )
    assert emg.status_code == 200
    assert "unconfigured" in emg.json()["reply"].lower()

    # 4. Uncovered city must clearly say data is unavailable
    mumbai = client.post(
        "/api/v1/assistant/chat",
        json={"message": "Find parking in Mumbai"},
    )
    assert mumbai.status_code == 200
    assert "unavailable" in mumbai.json()["reply"].lower() or "does not have" in mumbai.json()["reply"].lower()
