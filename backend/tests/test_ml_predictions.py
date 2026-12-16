from datetime import datetime

from fastapi.testclient import TestClient

from app.ml import BaseParkingPredictor, RandomForestParkingPredictor, SameHourBaselinePredictor


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_ml_components_are_modular():
    assert issubclass(SameHourBaselinePredictor, BaseParkingPredictor)
    assert issubclass(RandomForestParkingPredictor, BaseParkingPredictor)


def test_request_prediction_history_and_confidence_endpoints(client: TestClient):
    zones_resp = client.get("/api/v1/zones")
    assert zones_resp.status_code == 200
    zones = zones_resp.json()
    assert len(zones) > 0

    available_zone = next(z for z in zones if z["parking_status"] == "available")
    unknown_zone = next(z for z in zones if z["parking_status"] == "unknown")
    restricted_zone = next(z for z in zones if z["parking_status"] == "restricted")

    # 1. Request prediction for available zone
    pred_resp = client.post(
        "/api/v1/predictions/predict",
        json={"zone_id": available_zone["id"], "horizon_minutes": 30},
    )
    assert pred_resp.status_code == 200, pred_resp.text
    pred = pred_resp.json()
    assert pred["zone_id"] == available_zone["id"]
    assert 0 <= pred["predicted_free_spaces"] <= available_zone["estimated_capacity"]
    assert 0.0 <= pred["predicted_occupancy_pct"] <= 100.0
    assert pred["expected_demand"] in ("low", "moderate", "high", "very_high")
    assert pred["model_name"] == "random_forest"
    assert "predicted_for" in pred and "generated_at" in pred
    assert "synthetic" in pred["accuracy_disclaimer"].lower()
    assert "not demonstrate real-world accuracy" in pred["accuracy_disclaimer"].lower()

    # 2. Fetch prediction history for that zone
    hist_resp = client.get(f"/api/v1/predictions/history?zone_id={available_zone['id']}&limit=10")
    assert hist_resp.status_code == 200, hist_resp.text
    history = hist_resp.json()
    assert len(history) >= 1
    assert any(item["id"] == pred["prediction_id"] for item in history)
    assert history[0]["actual_observed_occupancy_pct"] is not None

    # 3. Fetch prediction confidence — honest downgrade for unknown & restricted zones
    conf_unknown = client.get(f"/api/v1/predictions/confidence/{unknown_zone['id']}")
    assert conf_unknown.status_code == 200
    c_u = conf_unknown.json()
    assert c_u["confidence_justified"] is False
    assert "unknown" in c_u["justification_reason"].lower()

    conf_restricted = client.get(f"/api/v1/predictions/confidence/{restricted_zone['id']}")
    assert conf_restricted.status_code == 200
    c_r = conf_restricted.json()
    assert c_r["confidence_justified"] is False
    assert "restricted" in c_r["justification_reason"].lower()


def test_admin_prediction_analytics_time_split_and_evaluation(client: TestClient):
    driver_token = _login(client, "driver.demo@parkmind.example.com", "driver123")
    admin_token = _login(client, "admin.demo@parkmind.example.com", "admin123")

    # Driver cannot access admin analytics predictions
    r_forbidden = client.get(
        "/api/v1/admin/analytics/predictions",
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert r_forbidden.status_code == 403

    # Admin gets chronological time-split evaluation + baseline comparison
    r_eval = client.get(
        "/api/v1/admin/analytics/predictions?horizon_minutes=30",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert r_eval.status_code == 200, r_eval.text
    data = r_eval.json()

    assert data["model_name"] == "random_forest"
    assert "chronological time-based split" in data["split_strategy"].lower()
    train_end = datetime.fromisoformat(data["train_end"])
    test_start = datetime.fromisoformat(data["test_start"])
    assert train_end < test_start

    assert data["train_rows"] > 0 and data["test_rows"] > 0
    assert data["simulated_mae_pct"] >= 0.0
    assert data["baseline_mae_pct"] >= 0.0
    assert len(data["feature_importances"]) > 0
    assert len(data["prediction_vs_actual"]) > 0
    assert len(data["zone_performance"]) > 0
    assert len(data["historical_trends"]) == 24
    assert len(data["baseline_vs_observed"]) > 0
    assert len(data["zone_forecasts"]) > 0
    assert "do not demonstrate real-world accuracy" in data["accuracy_disclaimer"].lower()

    # Retrain endpoint works and logs audit entry
    r_retrain = client.post(
        "/api/v1/admin/analytics/predictions/retrain?horizon_minutes=60",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert r_retrain.status_code == 200, r_retrain.text
    retrained = r_retrain.json()
    assert retrained["horizon_minutes"] == 60
