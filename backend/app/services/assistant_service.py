import math
from typing import Optional

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.models import EmergencyResource, ParkingZone
from app.services.voice_service import normalize_place_and_geocode


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dlng / 2) ** 2
    )
    return round(r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 1)


def _call_configured_llm(system_prompt: str, user_message: str) -> Optional[tuple[str, str]]:
    settings = get_settings()

    if settings.OPENAI_API_KEY.strip():
        try:
            with httpx.Client(timeout=8.0) as client:
                res = client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY.strip()}"},
                    json={
                        "model": settings.LLM_MODEL,
                        "temperature": 0.1,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_message},
                        ],
                    },
                )
                if res.status_code == 200:
                    data = res.json()
                    text = data["choices"][0]["message"]["content"].strip()
                    return text, f"llm:openai:{settings.LLM_MODEL}"
        except Exception:
            pass

    if settings.GEMINI_API_KEY.strip():
        try:
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"gemini-2.0-flash:generateContent?key={settings.GEMINI_API_KEY.strip()}"
            )
            with httpx.Client(timeout=8.0) as client:
                res = client.post(
                    url,
                    json={
                        "contents": [
                            {
                                "role": "user",
                                "parts": [
                                    {"text": f"{system_prompt}\n\nUser Question: {user_message}"}
                                ],
                            }
                        ]
                    },
                )
                if res.status_code == 200:
                    data = res.json()
                    text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
                    return text, "llm:gemini"
        except Exception:
            pass

    return None


def answer_assistant_query(
    db: Session,
    *,
    message: str,
    user_lat: Optional[float] = None,
    user_lng: Optional[float] = None,
    selected_zone_id: Optional[int] = None,
) -> dict:
    zones = (
        db.scalars(
            select(ParkingZone)
            .options(joinedload(ParkingZone.capacity_record), joinedload(ParkingZone.predictions))
            .where(ParkingZone.is_active.is_(True))
        )
        .unique()
        .all()
    )
    emergency_rows = db.scalars(select(EmergencyResource)).all()

    origin_lat = user_lat if user_lat is not None else 21.1458
    origin_lng = user_lng if user_lng is not None else 79.0882

    enriched = []
    for z in zones:
        dist = _haversine_km(origin_lat, origin_lng, float(z.latitude), float(z.longitude))
        enriched.append((dist, z))
    enriched.sort(key=lambda pair: pair[0])

    # Build grounded snapshot for optional LLM call
    zone_facts = "\n".join(
        f"- id={z.id} | {z.zone_name} | locality={z.locality} | status={z.parking_status} | "
        f"free={z.estimated_free_spaces}/{z.estimated_capacity} | dist={dist}km | "
        f"legal={z.legal_verification_status} | conf={round(z.data_confidence * 100)}% | "
        f"is_simulated={z.is_simulated}"
        for dist, z in enriched
    )
    emergency_facts = "\n".join(
        f"- {e.title}: status={e.status}, contact={e.contact_placeholder}"
        for e in emergency_rows
    )

    system_prompt = (
        "You are the PARKMIND Parking Assistant for Nagpur, Maharashtra.\n"
        "STRICT SAFETY RULES:\n"
        "1. Use ONLY the database facts provided below.\n"
        "2. NEVER invent parking locations, availability counts, legal permits, routes, or emergency phone numbers.\n"
        "3. Clearly note when data is simulated or unavailable.\n"
        "4. Never promise guaranteed reservations on VACATING_SOON claims.\n\n"
        f"DATABASE ZONES:\n{zone_facts}\n\nEMERGENCY RESOURCES:\n{emergency_facts}"
    )

    llm_res = _call_configured_llm(system_prompt, message)
    if llm_res:
        reply_text, source_tag = llm_res
        recommended = next(
            (z for _, z in enriched if z.parking_status == "available"),
            None,
        )
        return {
            "reply": reply_text,
            "source": source_tag,
            "recommended_zone_id": recommended.id if recommended else None,
            "recommended_zone_name": recommended.zone_name if recommended else None,
            "grounded_zones_count": len(zones),
        }

    # Deterministic strictly DB-grounded assistant
    q = message.lower().strip()

    # Check if user asked about an uncovered non-Nagpur city
    for external_city in ("mumbai", "pune", "delhi", "bangalore", "bengaluru", "hyderabad", "chennai"):
        if external_city in q:
            return {
                "reply": (
                    f"Data unavailable: PARKMIND does not have parking data for {external_city.title()}. "
                    "Current simulated pilot coverage is limited to Sitabuldi, Mohan Nagar, "
                    "Manewada, Civil Lines, and Jaripatka in Nagpur."
                ),
                "source": "db_grounded_local",
                "recommended_zone_id": None,
                "recommended_zone_name": None,
                "grounded_zones_count": len(zones),
            }

    if any(k in q for k in ("emergency", "helpline", "towing", "police", "phone", "number")):
        if not emergency_rows:
            reply = "No emergency contact records are configured in the database."
        else:
            unconfigured = all(e.contact_placeholder == "UNCONFIGURED_PLACEHOLDER" for e in emergency_rows)
            reply = (
                "Emergency contacts in PARKMIND are currently unconfigured placeholders "
                "(no phone numbers are stored or invented). Contact official local public "
                "emergency services directly if needed."
                if unconfigured
                else "; ".join(f"{e.title}: {e.contact_placeholder}" for e in emergency_rows)
            )
        return {
            "reply": reply,
            "source": "db_grounded_local",
            "recommended_zone_id": None,
            "recommended_zone_name": None,
            "grounded_zones_count": len(zones),
        }

    if any(k in q for k in ("colour", "color", "legend", "marker", "green", "red", "orange", "grey", "purple")):
        return {
            "reply": (
                "PARKMIND marker colours & statuses: "
                "Green (AVAILABLE) = recent reliable evidence shows free spaces; "
                "Red (OCCUPIED) = active sessions or corroborated reports indicate full; "
                "Orange (VACATING_SOON) = a driver reported leaving (not a guaranteed spot); "
                "Grey (UNKNOWN) = stale, missing, or conflicting data; "
                "Purple (RESTRICTED) = parking not legally permitted or public access unverified."
            ),
            "source": "db_grounded_local",
            "recommended_zone_id": None,
            "recommended_zone_name": None,
            "grounded_zones_count": len(zones),
        }

    if any(k in q for k in ("report", "incorrect", "leaving", "exit signal", "grace", "session", "extend")):
        return {
            "reply": (
                "Parking actions & rules: Tap 'I parked here' with your vehicle type and expected "
                "duration (5-10m, 30m, 1h, or custom). When expected end time arrives, a 30-minute "
                "grace period starts; after 30 minutes without confirmation, the session expires "
                "and the zone becomes UNKNOWN (never automatically AVAILABLE). Use 'I'm leaving' "
                "to emit a non-guaranteed VACATING_SOON signal, or 'Report occupied/available/incorrect info' "
                "on any zone details page."
            ),
            "source": "db_grounded_local",
            "recommended_zone_id": None,
            "recommended_zone_name": None,
            "grounded_zones_count": len(zones),
        }

    if any(k in q for k in ("navigat", "route", "direction", "osrm", "entrance")):
        return {
            "reply": (
                "PARKMIND routes you via OSRM to the zone's designated entrance coordinates "
                "(with external Google Maps / OSM fallback links). Routing to RESTRICTED or "
                "unverified zones is blocked to prevent unsafe or illegal access."
            ),
            "source": "db_grounded_local",
            "recommended_zone_id": None,
            "recommended_zone_name": None,
            "grounded_zones_count": len(zones),
        }

    # Check if user asked about a specific zone or Nagpur pilot locality
    if selected_zone_id is not None and any(
        k in q for k in ("this zone", "availability", "status", "selected", "confidence", "explain")
    ):
        sel = next((z for _, z in enriched if z.id == selected_zone_id), None)
        if sel:
            return {
                "reply": (
                    f"{sel.zone_name} ({sel.locality}) is currently {sel.parking_status.upper()} "
                    f"with {sel.estimated_free_spaces}/{sel.estimated_capacity} estimated free spaces "
                    f"(confidence {round(sel.data_confidence * 100)}%, legal status: {sel.legal_verification_status}). "
                    f"{sel.status_reason or ''}"
                ).strip(),
                "source": "db_grounded_local",
                "recommended_zone_id": sel.id,
                "recommended_zone_name": sel.zone_name,
                "grounded_zones_count": len(zones),
            }

    place, _, _ = normalize_place_and_geocode(message)
    if place:
        matching = [(d, z) for d, z in enriched if z.locality.lower() == place.lower()]
        open_matches = [(d, z) for d, z in matching if z.parking_status == "available"]
        if open_matches:
            dist, best = open_matches[0]
            return {
                "reply": (
                    f"In {place} (simulated dataset), {best.zone_name} is {dist} km away and "
                    f"AVAILABLE with {best.estimated_free_spaces}/{best.estimated_capacity} estimated "
                    f"free spaces (confidence {round(best.data_confidence * 100)}%)."
                ),
                "source": "db_grounded_local",
                "recommended_zone_id": best.id,
                "recommended_zone_name": best.zone_name,
                "grounded_zones_count": len(zones),
            }
        if matching:
            dist, first = matching[0]
            return {
                "reply": (
                    f"In {place} (simulated dataset), {len(matching)} zone(s) exist, but none "
                    f"currently show AVAILABLE spaces (nearest: {first.zone_name}, status: "
                    f"{first.parking_status.upper()}, {dist} km away)."
                ),
                "source": "db_grounded_local",
                "recommended_zone_id": first.id,
                "recommended_zone_name": first.zone_name,
                "grounded_zones_count": len(zones),
            }
        return {
            "reply": f"No parking zones are currently registered for {place} in the backend database.",
            "source": "db_grounded_local",
            "recommended_zone_id": None,
            "recommended_zone_name": None,
            "grounded_zones_count": len(zones),
        }

    # General nearby parking query
    open_nearby = [(d, z) for d, z in enriched if z.parking_status == "available"]
    if open_nearby:
        dist, best = open_nearby[0]
        return {
            "reply": (
                f"Nearest AVAILABLE simulated zone is {best.zone_name} in {best.locality} "
                f"({dist} km away) with {best.estimated_free_spaces}/{best.estimated_capacity} "
                f"estimated free spaces (confidence {round(best.data_confidence * 100)}%, "
                f"legal status: {best.legal_verification_status})."
            ),
            "source": "db_grounded_local",
            "recommended_zone_id": best.id,
            "recommended_zone_name": best.zone_name,
            "grounded_zones_count": len(zones),
        }

    if not zones:
        return {
            "reply": "Parking availability data is currently unavailable in the backend database.",
            "source": "db_grounded_local",
            "recommended_zone_id": None,
            "recommended_zone_name": None,
            "grounded_zones_count": 0,
        }

    return {
        "reply": (
            f"All {len(zones)} zones in the database are currently OCCUPIED, VACATING_SOON, "
            "UNKNOWN, or RESTRICTED. No guaranteed available bays found right now."
        ),
        "source": "db_grounded_local",
        "recommended_zone_id": enriched[0][1].id if enriched else None,
        "recommended_zone_name": enriched[0][1].zone_name if enriched else None,
        "grounded_zones_count": len(zones),
    }
