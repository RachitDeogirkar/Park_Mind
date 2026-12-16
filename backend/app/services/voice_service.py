import re
from typing import Optional

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import ParkingZone, SearchEvent
from app.services.zone_service import serialize_zone

NAGPUR_LOCALITY_ALIASES: dict[str, dict] = {
    "Sitabuldi": {
        "lat": 21.1444,
        "lng": 79.0830,
        "keywords": [
            "sitabuldi",
            "sitabardi",
            "सीताबर्डी",
            "सीताबरडी",
            "सीताबर्डीजवळ",
            "सीताबर्डीच्या",
        ],
    },
    "Mohan Nagar": {
        "lat": 21.1618,
        "lng": 79.0856,
        "keywords": [
            "mohan nagar",
            "mohannagar",
            "मोहन नगर",
            "मोहननगर",
            "मोहननगरजवळ",
        ],
    },
    "Manewada": {
        "lat": 21.1066,
        "lng": 79.1045,
        "keywords": [
            "manewada",
            "मानेवाडा",
            "मानेवाडाजवळ",
            "मानेवाड्याजवळ",
        ],
    },
    "Civil Lines": {
        "lat": 21.1539,
        "lng": 79.0706,
        "keywords": [
            "civil lines",
            "civillines",
            "सिविल लाइंस",
            "सिविल लाइन्स",
            "सिव्हिल लाईन्स",
            "सिव्हिल लाइन्स",
        ],
    },
    "Jaripatka": {
        "lat": 21.1846,
        "lng": 79.0878,
        "keywords": [
            "jaripatka",
            "जरीपटका",
            "जरीपटकाजवळ",
            "जरीपटक्याजवळ",
        ],
    },
}


def detect_language(text: str, hint: Optional[str] = None) -> str:
    if hint:
        h = hint.lower()
        if h.startswith("mr"):
            return "mr"
        if h.startswith("hi"):
            return "hi"
        if h.startswith("en"):
            return "en"

    # Marathi markers in Devanagari
    if any(w in text for w in ("मला", "जवळ", "शोधायची", "आहे", "दाखवा", "निघत", "वेळ", "मी")):
        return "mr"
    # Hindi markers or Devanagari range
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    return "en"


def normalize_place_and_geocode(text: str) -> tuple[Optional[str], Optional[float], Optional[float]]:
    lowered = text.lower().strip()
    for canonical, info in NAGPUR_LOCALITY_ALIASES.items():
        for kw in info["keywords"]:
            if kw in lowered or kw in text:
                return canonical, info["lat"], info["lng"]
    return None, None, None


def detect_voice_intent(text: str) -> tuple[str, bool, Optional[str]]:
    lowered = text.lower()

    if any(
        phrase in lowered or phrase in text
        for phrase in (
            "i parked here",
            "parked here",
            "start session",
            "पार्क किया",
            "पार्किंग शुरू",
            "गाडी पार्क",
        )
    ):
        return "session_action", True, "park_here"

    if any(
        phrase in lowered or phrase in text
        for phrase in (
            "i'm leaving",
            "im leaving",
            "i am leaving",
            "निकल रहा",
            "बाहर जा रहा",
            "निघत आहे",
        )
    ):
        return "session_action", True, "im_leaving"

    if any(
        phrase in lowered or phrase in text
        for phrase in (
            "extend parking",
            "extend time",
            "समय बढ़ा",
            "वेळ वाढव",
        )
    ):
        return "session_action", True, "extend"

    return "search_parking", False, None


def interpret_voice_command(
    db: Session,
    *,
    transcript: str,
    language_hint: Optional[str] = None,
    user_id: Optional[int] = None,
) -> dict:
    lang = detect_language(transcript, language_hint)
    place, lat, lng = normalize_place_and_geocode(transcript)
    intent, requires_confirm, proposed_action = detect_voice_intent(transcript)

    stmt = (
        select(ParkingZone)
        .options(joinedload(ParkingZone.capacity_record), joinedload(ParkingZone.predictions))
        .where(
            ParkingZone.is_active.is_(True),
            ParkingZone.parking_status != "restricted",
        )
    )
    if place:
        stmt = stmt.where(ParkingZone.locality.ilike(f"%{place}%"))
    else:
        clean = transcript.strip()
        if clean:
            stmt = stmt.where(
                or_(
                    ParkingZone.zone_name.ilike(f"%{clean}%"),
                    ParkingZone.locality.ilike(f"%{clean}%"),
                )
            )

    zones = db.scalars(stmt.order_by(ParkingZone.estimated_free_spaces.desc())).unique().all()
    serialized = [serialize_zone(z) for z in zones]

    db.add(
        SearchEvent(
            user_id=user_id,
            query_text=f"[voice:{lang}] {transcript[:220]}",
            locality_filter=place,
            results_count=len(serialized),
        )
    )
    db.commit()

    open_zones = [z for z in serialized if z.parking_status == "available"]
    total_free = sum(z.estimated_free_spaces for z in open_zones)

    if requires_confirm:
        if lang == "hi":
            spoken = f"क्या आप वाकई '{proposed_action}' पार्किंग सत्र कार्रवाई की पुष्टि करना चाहते हैं?"
        elif lang == "mr":
            spoken = f"तुम्हाला खरोखर '{proposed_action}' पार्किंग सत्र कृतीची पुष्टी करायची आहे का?"
        else:
            spoken = f"Please confirm before executing the '{proposed_action}' session action."
    elif not serialized:
        if lang == "hi":
            spoken = "क्षमा करें, इस स्थान के लिए सिम्युलेटेड पार्किंग डेटा उपलब्ध नहीं है।"
        elif lang == "mr":
            spoken = "क्षमस्व, या ठिकाणासाठी सिम्युलेटेड पार्किंग डेटा उपलब्ध नाही."
        else:
            spoken = "No matching parking zones were found in the current Nagpur pilot dataset."
    else:
        place_label = place or "Nagpur"
        if lang == "hi":
            spoken = (
                f"{place_label} में {len(serialized)} सिम्युलेटेड ज़ोन मिले, "
                f"जिनमें {len(open_zones)} उपलब्ध हैं (कुल {total_free} खाली स्थान)।"
            )
        elif lang == "mr":
            spoken = (
                f"{place_label} मध्ये {len(serialized)} सिम्युलेटेड झोन सापडले, "
                f"त्यापैकी {len(open_zones)} उपलब्ध आहेत (एकूण {total_free} मोकळ्या जागा)."
            )
        else:
            spoken = (
                f"Found {len(serialized)} simulated zone(s) near {place_label}; "
                f"{len(open_zones)} currently available with {total_free} estimated free spaces."
            )

    return {
        "transcript": transcript,
        "detected_language": lang,
        "normalized_place": place,
        "geocoded_lat": lat,
        "geocoded_lng": lng,
        "intent": intent,
        "requires_confirmation": requires_confirm,
        "proposed_action": proposed_action,
        "spoken_reply": spoken,
        "zones": serialized,
    }
