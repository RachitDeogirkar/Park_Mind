"""
Idempotent database seed script for PARKMIND Nagpur pilot demo dataset.

IMPORTANT: Every seeded parking zone, capacity record, prediction, session,
report, and emergency resource is explicitly marked SIMULATED and must NOT
be presented as verified public parking or real emergency contacts.
"""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.database.session import SessionLocal
from app.models import (
    EmergencyResource,
    Notification,
    ParkingReport,
    ParkingRestriction,
    ParkingSession,
    ParkingZone,
    ParkingZoneCapacity,
    PredictionRecord,
    Role,
    SavedLocation,
    User,
    VacancyClaim,
)


def seed_database(db: Session) -> None:
    now = datetime.now(timezone.utc)

    # 1. Roles
    role_specs = [
        ("driver", "Standard urban driver discovering and reporting parking"),
        ("admin", "Municipal administrator managing zones, verification, and analytics"),
        ("operator", "Field parking lot operator updating bay occupancy"),
    ]
    roles_by_name: dict[str, Role] = {}
    for role_name, desc in role_specs:
        role = db.scalar(select(Role).where(Role.name == role_name))
        if not role:
            role = Role(name=role_name, description=desc)
            db.add(role)
            db.flush()
        roles_by_name[role_name] = role

    # 2. Demo Users (Driver + Admin)
    driver = db.scalar(select(User).where(User.email == "driver.demo@parkmind.example.com"))
    if not driver:
        driver = User(
            role_id=roles_by_name["driver"].id,
            full_name="Aarav Deshmukh (SIMULATED)",
            email="driver.demo@parkmind.example.com",
            password_hash=hash_password("driver123"),
            vehicle_plate="MH-31-DEMO-01",
            preferred_vehicle="4-Wheeler",
            preferred_locality="Sitabuldi",
        )
        db.add(driver)
        db.flush()

    admin = db.scalar(select(User).where(User.email == "admin.demo@parkmind.example.com"))
    if not admin:
        admin = User(
            role_id=roles_by_name["admin"].id,
            full_name="Municipal Operator (SIMULATED)",
            email="admin.demo@parkmind.example.com",
            password_hash=hash_password("admin123"),
            preferred_vehicle="4-Wheeler",
            preferred_locality="Civil Lines",
        )
        db.add(admin)
        db.flush()

    # 3. Simulated Nagpur Parking Zones (Explicitly marked SIMULATED)
    demo_zones = [
        {
            "zone_code": "SIM-STB-01",
            "zone_name": "SIMULATED — Sitabuldi Hub Alpha",
            "locality": "Sitabuldi",
            "latitude": Decimal("21.144800"),
            "longitude": Decimal("79.083400"),
            "safe_entrance_lat": Decimal("21.144650"),
            "safe_entrance_lng": Decimal("79.083250"),
            "zone_type": "Multi-Level Plaza",
            "vehicle_type": "both",
            "estimated_capacity": 80,
            "estimated_free_spaces": 24,
            "two_w_cap": 45,
            "two_w_free": 14,
            "four_w_cap": 35,
            "four_w_free": 10,
            "parking_status": "available",
            "hourly_rate_inr": Decimal("30.00"),
            "permitted_hours": "06:00 - 23:00 (SIMULATED)",
            "data_confidence": 0.89,
            "pred_occ": 74.0,
            "amenities": ["SIMULATED Covered Bays", "EV Ready Placeholder"],
        },
        {
            "zone_code": "SIM-STB-02",
            "zone_name": "SIMULATED — Sitabuldi Market Edge",
            "locality": "Sitabuldi",
            "latitude": Decimal("21.142200"),
            "longitude": Decimal("79.081100"),
            "safe_entrance_lat": Decimal("21.142100"),
            "safe_entrance_lng": Decimal("79.081000"),
            "zone_type": "On-Street Bay",
            "vehicle_type": "both",
            "estimated_capacity": 35,
            "estimated_free_spaces": 0,
            "two_w_cap": 20,
            "two_w_free": 0,
            "four_w_cap": 15,
            "four_w_free": 0,
            "parking_status": "occupied",
            "hourly_rate_inr": Decimal("20.00"),
            "permitted_hours": "08:00 - 22:00 (SIMULATED)",
            "data_confidence": 0.91,
            "pred_occ": 92.0,
            "amenities": ["SIMULATED Street Marking"],
        },
        {
            "zone_code": "SIM-CVL-01",
            "zone_name": "SIMULATED — Civil Lines Civic Lot",
            "locality": "Civil Lines",
            "latitude": Decimal("21.154400"),
            "longitude": Decimal("79.070900"),
            "safe_entrance_lat": Decimal("21.154300"),
            "safe_entrance_lng": Decimal("79.070750"),
            "zone_type": "Off-Street Lot",
            "vehicle_type": "both",
            "estimated_capacity": 60,
            "estimated_free_spaces": 31,
            "two_w_cap": 35,
            "two_w_free": 18,
            "four_w_cap": 25,
            "four_w_free": 13,
            "parking_status": "available",
            "hourly_rate_inr": Decimal("25.00"),
            "permitted_hours": "07:00 - 21:00 (SIMULATED)",
            "data_confidence": 0.86,
            "pred_occ": 52.0,
            "amenities": ["SIMULATED Shaded Lot", "Accessible Bay"],
        },
        {
            "zone_code": "SIM-CVL-02",
            "zone_name": "SIMULATED — Civil Lines West Annex",
            "locality": "Civil Lines",
            "latitude": Decimal("21.151800"),
            "longitude": Decimal("79.067200"),
            "safe_entrance_lat": Decimal("21.151750"),
            "safe_entrance_lng": Decimal("79.067100"),
            "zone_type": "Designated Zone",
            "vehicle_type": "four_wheeler",
            "estimated_capacity": 40,
            "estimated_free_spaces": 3,
            "two_w_cap": 0,
            "two_w_free": 0,
            "four_w_cap": 40,
            "four_w_free": 3,
            "parking_status": "vacating_soon",
            "hourly_rate_inr": Decimal("30.00"),
            "permitted_hours": "08:00 - 20:00 (SIMULATED)",
            "data_confidence": 0.83,
            "pred_occ": 68.0,
            "amenities": ["SIMULATED 4W Only"],
        },
        {
            "zone_code": "SIM-CVL-03",
            "zone_name": "SIMULATED — Civil Lines Restricted Zone",
            "locality": "Civil Lines",
            "latitude": Decimal("21.156100"),
            "longitude": Decimal("79.073400"),
            "safe_entrance_lat": Decimal("21.156000"),
            "safe_entrance_lng": Decimal("79.073300"),
            "zone_type": "Restricted Corridor",
            "vehicle_type": "both",
            "estimated_capacity": 20,
            "estimated_free_spaces": 0,
            "two_w_cap": 10,
            "two_w_free": 0,
            "four_w_cap": 10,
            "four_w_free": 0,
            "parking_status": "restricted",
            "legal_status": "RESTRICTED_UNVERIFIED",
            "status_reason": "Parking not legally permitted or public access unverified (SIMULATED).",
            "hourly_rate_inr": Decimal("0.00"),
            "permitted_hours": "No Public Parking (SIMULATED)",
            "data_confidence": 0.95,
            "pred_occ": 100.0,
            "amenities": ["SIMULATED Restricted Flag"],
        },
        {
            "zone_code": "SIM-MHN-01",
            "zone_name": "SIMULATED — Mohan Nagar Transit Bay",
            "locality": "Mohan Nagar",
            "latitude": Decimal("21.162100"),
            "longitude": Decimal("79.085900"),
            "safe_entrance_lat": Decimal("21.162000"),
            "safe_entrance_lng": Decimal("79.085800"),
            "zone_type": "Off-Street Lot",
            "vehicle_type": "both",
            "estimated_capacity": 45,
            "estimated_free_spaces": 4,
            "two_w_cap": 25,
            "two_w_free": 3,
            "four_w_cap": 20,
            "four_w_free": 1,
            "parking_status": "vacating_soon",
            "hourly_rate_inr": Decimal("20.00"),
            "permitted_hours": "06:00 - 22:00 (SIMULATED)",
            "data_confidence": 0.81,
            "pred_occ": 64.0,
            "amenities": ["SIMULATED 2W Priority Row"],
        },
        {
            "zone_code": "SIM-MHN-02",
            "zone_name": "SIMULATED — Mohan Nagar North Pocket",
            "locality": "Mohan Nagar",
            "latitude": Decimal("21.164500"),
            "longitude": Decimal("79.082500"),
            "safe_entrance_lat": Decimal("21.164400"),
            "safe_entrance_lng": Decimal("79.082450"),
            "zone_type": "On-Street Bay",
            "vehicle_type": "two_wheeler",
            "estimated_capacity": 25,
            "estimated_free_spaces": 0,
            "two_w_cap": 25,
            "two_w_free": 0,
            "four_w_cap": 0,
            "four_w_free": 0,
            "parking_status": "unknown",
            "hourly_rate_inr": Decimal("15.00"),
            "permitted_hours": "SIMULATED — Stale Telemetry",
            "data_confidence": 0.55,
            "pred_occ": 58.0,
            "amenities": ["SIMULATED 2W Bays"],
        },
        {
            "zone_code": "SIM-MNW-01",
            "zone_name": "SIMULATED — Manewada Square Lot",
            "locality": "Manewada",
            "latitude": Decimal("21.107200"),
            "longitude": Decimal("79.104800"),
            "safe_entrance_lat": Decimal("21.107100"),
            "safe_entrance_lng": Decimal("79.104700"),
            "zone_type": "Off-Street Lot",
            "vehicle_type": "both",
            "estimated_capacity": 55,
            "estimated_free_spaces": 29,
            "two_w_cap": 35,
            "two_w_free": 19,
            "four_w_cap": 20,
            "four_w_free": 10,
            "parking_status": "available",
            "hourly_rate_inr": Decimal("20.00"),
            "permitted_hours": "07:00 - 23:00 (SIMULATED)",
            "data_confidence": 0.87,
            "pred_occ": 49.0,
            "amenities": ["SIMULATED Wide Entry"],
        },
        {
            "zone_code": "SIM-JRP-01",
            "zone_name": "SIMULATED — Jaripatka Market Lot",
            "locality": "Jaripatka",
            "latitude": Decimal("21.184800"),
            "longitude": Decimal("79.088100"),
            "safe_entrance_lat": Decimal("21.184700"),
            "safe_entrance_lng": Decimal("79.088000"),
            "zone_type": "Off-Street Lot",
            "vehicle_type": "both",
            "estimated_capacity": 50,
            "estimated_free_spaces": 1,
            "two_w_cap": 30,
            "two_w_free": 1,
            "four_w_cap": 20,
            "four_w_free": 0,
            "parking_status": "occupied",
            "hourly_rate_inr": Decimal("20.00"),
            "permitted_hours": "07:00 - 22:30 (SIMULATED)",
            "data_confidence": 0.90,
            "pred_occ": 88.0,
            "amenities": ["SIMULATED Market Access"],
        },
        {
            "zone_code": "SIM-JRP-02",
            "zone_name": "SIMULATED — Jaripatka East Bay",
            "locality": "Jaripatka",
            "latitude": Decimal("21.182500"),
            "longitude": Decimal("79.092400"),
            "safe_entrance_lat": Decimal("21.182400"),
            "safe_entrance_lng": Decimal("79.092300"),
            "zone_type": "Designated Zone",
            "vehicle_type": "both",
            "estimated_capacity": 40,
            "estimated_free_spaces": 17,
            "two_w_cap": 25,
            "two_w_free": 11,
            "four_w_cap": 15,
            "four_w_free": 6,
            "parking_status": "available",
            "hourly_rate_inr": Decimal("15.00"),
            "permitted_hours": "07:00 - 22:00 (SIMULATED)",
            "data_confidence": 0.84,
            "pred_occ": 59.0,
            "amenities": ["SIMULATED Evening Lighting"],
        },
    ]

    zones_by_code: dict[str, ParkingZone] = {}
    for z in demo_zones:
        existing = db.scalar(select(ParkingZone).where(ParkingZone.zone_code == z["zone_code"]))
        if not existing:
            lat = float(z["latitude"])
            lng = float(z["longitude"])
            geometry = {
                "type": "Polygon",
                "coordinates": [[
                    [lng - 0.0003, lat - 0.0003],
                    [lng + 0.0003, lat - 0.0003],
                    [lng + 0.0003, lat + 0.0003],
                    [lng - 0.0003, lat + 0.0003],
                    [lng - 0.0003, lat - 0.0003],
                ]],
            }
            existing = ParkingZone(
                zone_code=z["zone_code"],
                zone_name=z["zone_name"],
                locality=z["locality"],
                latitude=z["latitude"],
                longitude=z["longitude"],
                zone_geometry=geometry,
                safe_entrance_lat=z["safe_entrance_lat"],
                safe_entrance_lng=z["safe_entrance_lng"],
                zone_type=z["zone_type"],
                vehicle_type=z["vehicle_type"],
                estimated_capacity=z["estimated_capacity"],
                estimated_free_spaces=z["estimated_free_spaces"],
                parking_status=z["parking_status"],
                legal_verification_status=z.get("legal_status", "SIMULATED"),
                status_reason=z.get("status_reason", "Simulated Nagpur pilot telemetry."),
                permitted_hours=z["permitted_hours"],
                last_updated_at=now,
                verification_source="SIMULATED_DEMO",
                data_confidence=z["data_confidence"],
                hourly_rate_inr=z["hourly_rate_inr"],
                amenities=z["amenities"],
                is_simulated=True,
                is_active=True,
                created_by_user_id=admin.id,
            )
            db.add(existing)
            db.flush()

            occ_rate = (
                (z["estimated_capacity"] - z["estimated_free_spaces"]) / z["estimated_capacity"]
                if z["estimated_capacity"] > 0
                else 0.0
            )
            db.add(
                ParkingZoneCapacity(
                    zone_id=existing.id,
                    total_capacity=z["estimated_capacity"],
                    free_spaces=z["estimated_free_spaces"],
                    two_wheeler_capacity=z["two_w_cap"],
                    two_wheeler_free=z["two_w_free"],
                    four_wheeler_capacity=z["four_w_cap"],
                    four_wheeler_free=z["four_w_free"],
                    occupancy_rate=round(occ_rate, 4),
                    is_simulated=True,
                    recorded_at=now,
                )
            )
            db.add(
                ParkingRestriction(
                    zone_id=existing.id,
                    restriction_type="peak_hour_rule",
                    description="SIMULATED restriction placeholder — verify official signage on-site.",
                    active_days="Mon-Sat",
                    start_time="09:00",
                    end_time="21:00",
                    is_active=True,
                    is_simulated=True,
                )
            )
            db.add(
                PredictionRecord(
                    zone_id=existing.id,
                    horizon_minutes=30,
                    predicted_occupancy_pct=z["pred_occ"],
                    predicted_free_spaces=max(
                        0,
                        round(z["estimated_capacity"] * (1.0 - z["pred_occ"] / 100.0)),
                    ),
                    confidence_score=z["data_confidence"],
                    model_version="simulated-baseline-v1",
                    is_simulated=True,
                    predicted_for=now + timedelta(minutes=30),
                )
            )
        zones_by_code[z["zone_code"]] = existing

    # 4. Simulated Sessions, Reports, Vacancy Claims, Saved Locations, Notifications, Emergency Resources
    if not db.scalar(select(ParkingSession)):
        stb = zones_by_code["SIM-STB-01"]
        cvl = zones_by_code["SIM-CVL-01"]
        active_start = now - timedelta(minutes=25)
        active_end = active_start + timedelta(minutes=60)
        past_start = now - timedelta(days=1, hours=2)
        past_end = past_start + timedelta(minutes=90)
        db.add_all([
            ParkingSession(
                user_id=driver.id,
                zone_id=stb.id,
                vehicle_number="MH-31-DEMO-01",
                vehicle_type="4-Wheeler",
                status="active",
                expected_duration_minutes=60,
                started_at=active_start,
                expected_end_at=active_end,
                grace_ends_at=active_end + timedelta(minutes=30),
                duration_minutes=25,
                estimated_cost_inr=Decimal("30.00"),
                is_simulated=True,
            ),
            ParkingSession(
                user_id=driver.id,
                zone_id=cvl.id,
                vehicle_number="MH-31-DEMO-01",
                vehicle_type="4-Wheeler",
                status="completed",
                expected_duration_minutes=90,
                started_at=past_start,
                expected_end_at=past_end,
                grace_ends_at=past_end + timedelta(minutes=30),
                ended_at=past_end,
                duration_minutes=90,
                estimated_cost_inr=Decimal("50.00"),
                is_simulated=True,
            ),
        ])

    if not db.scalar(select(ParkingReport)):
        mhn = zones_by_code["SIM-MHN-01"]
        stb2 = zones_by_code["SIM-STB-02"]
        db.add_all([
            ParkingReport(
                user_id=driver.id,
                zone_id=mhn.id,
                report_type="vacating_soon",
                reported_free_spaces=5,
                latitude=mhn.latitude,
                longitude=mhn.longitude,
                notes="SIMULATED — Two cars preparing to exit south lane.",
                moderation_status="pending",
                is_simulated=True,
            ),
            ParkingReport(
                user_id=driver.id,
                zone_id=stb2.id,
                report_type="full_lot",
                reported_free_spaces=0,
                latitude=stb2.latitude,
                longitude=stb2.longitude,
                notes="SIMULATED — Market edge bays full.",
                moderation_status="pending",
                is_simulated=True,
            ),
        ])

    if not db.scalar(select(VacancyClaim)):
        mhn = zones_by_code["SIM-MHN-01"]
        db.add(
            VacancyClaim(
                zone_id=mhn.id,
                user_id=driver.id,
                claim_type="vacating_in_5m",
                expected_vacate_at=now + timedelta(minutes=5),
                vehicle_type="4-Wheeler",
                status="active",
                is_simulated=True,
            )
        )

    if not db.scalar(select(SavedLocation)):
        stb = zones_by_code["SIM-STB-01"]
        cvl = zones_by_code["SIM-CVL-01"]
        db.add_all([
            SavedLocation(
                user_id=driver.id,
                zone_id=stb.id,
                label=stb.zone_name,
                locality=stb.locality,
                latitude=stb.latitude,
                longitude=stb.longitude,
                notes="SIMULATED — Preferred Sitabuldi bookmark",
            ),
            SavedLocation(
                user_id=driver.id,
                zone_id=cvl.id,
                label=cvl.zone_name,
                locality=cvl.locality,
                latitude=cvl.latitude,
                longitude=cvl.longitude,
                notes="SIMULATED — Civil Lines daytime bookmark",
            ),
        ])

    if not db.scalar(select(Notification)):
        db.add_all([
            Notification(
                user_id=driver.id,
                title="SIMULATED — Occupancy Forecast",
                message="SIMULATED — Sitabuldi Hub Alpha projected at 74% occupancy in 30 mins.",
                category="prediction",
                is_read=False,
                is_simulated=True,
            ),
            Notification(
                user_id=driver.id,
                title="SIMULATED — Session Started",
                message="SIMULATED — Demo parking session active at Sitabuldi Hub Alpha.",
                category="session",
                is_read=True,
                is_simulated=True,
            ),
        ])

    if not db.scalar(select(EmergencyResource)):
        db.add_all([
            EmergencyResource(
                title="Municipal Traffic & Parking Control Desk",
                category="municipal_traffic",
                locality="Nagpur",
                contact_placeholder="UNCONFIGURED_PLACEHOLDER",
                status="SIMULATED_PLACEHOLDER",
                instructions="Official municipal contact numbers must be populated by an authorized Nagpur administrator prior to production launch.",
                is_simulated=True,
            ),
            EmergencyResource(
                title="Authorized Towing & Impound Inquiry Desk",
                category="towing_recovery",
                locality="Nagpur",
                contact_placeholder="UNCONFIGURED_PLACEHOLDER",
                status="SIMULATED_PLACEHOLDER",
                instructions="Verify official RTO / Traffic Police channels before publishing vehicle recovery numbers.",
                is_simulated=True,
            ),
        ])

    db.commit()


if __name__ == "__main__":
    db = SessionLocal()
    try:
        seed_database(db)
        print("PARKMIND simulated Nagpur dataset seeded successfully.")
    finally:
        db.close()
