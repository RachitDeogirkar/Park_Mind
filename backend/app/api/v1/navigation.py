import math
from typing import Any, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.session import get_db
from app.models import ParkingZone
from app.services.status_engine import is_zone_restricted

router = APIRouter(prefix="/navigation", tags=["Navigation"])


class RouteRequest(BaseModel):
    zone_id: int
    origin_lat: float = Field(ge=-90, le=90)
    origin_lng: float = Field(ge=-180, le=180)


class RouteStepOut(BaseModel):
    instruction: str
    distance_m: float
    duration_s: float


class RouteResponse(BaseModel):
    zone_id: int
    zone_name: str
    locality: str
    entrance_lat: float
    entrance_lng: float
    distance_km: float
    duration_minutes: float
    route_source: str
    geometry: dict[str, Any]
    steps: list[RouteStepOut]
    google_maps_url: str
    osm_directions_url: str
    access_safety_notice: str
    is_simulated: bool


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
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _build_external_urls(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> tuple[str, str]:
    gmaps = (
        f"https://www.google.com/maps/dir/?api=1"
        f"&origin={origin_lat:.6f},{origin_lng:.6f}"
        f"&destination={dest_lat:.6f},{dest_lng:.6f}&travelmode=driving"
    )
    osm = (
        f"https://www.openstreetmap.org/directions?engine=fossgis_osrm_car"
        f"&route={origin_lat:.6f}%2C{origin_lng:.6f}%3B{dest_lat:.6f}%2C{dest_lng:.6f}"
    )
    return gmaps, osm


def fetch_osrm_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> Optional[dict[str, Any]]:
    settings = get_settings()
    base = settings.OSRM_BASE_URL.rstrip("/")
    if not base:
        return None
    url = (
        f"{base}/route/v1/driving/"
        f"{origin_lng:.6f},{origin_lat:.6f};{dest_lng:.6f},{dest_lat:.6f}"
        "?overview=full&geometries=geojson&steps=true"
    )
    try:
        with httpx.Client(timeout=settings.OSRM_REQUEST_TIMEOUT_SEC) as client:
            resp = client.get(url)
            if resp.status_code != 200:
                return None
            data = resp.json()
            if data.get("code") != "Ok" or not data.get("routes"):
                return None
            return data["routes"][0]
    except Exception:
        return None


@router.post("/route", response_model=RouteResponse)
def compute_navigation_route(
    payload: RouteRequest,
    db: Session = Depends(get_db),
) -> RouteResponse:
    zone = db.scalar(
        select(ParkingZone).where(
            ParkingZone.id == payload.zone_id,
            ParkingZone.is_active.is_(True),
        )
    )
    if not zone:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Parking zone not found",
        )

    # Safety rule: Never route users to or through restricted or unverified zones
    if is_zone_restricted(zone) or zone.legal_verification_status in (
        "pending_review",
        "pending_verification",
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Navigation blocked: parking is restricted or public access is "
                "unverified for this zone."
            ),
        )

    entrance_lat = float(
        zone.safe_entrance_lat if zone.safe_entrance_lat is not None else zone.latitude
    )
    entrance_lng = float(
        zone.safe_entrance_lng if zone.safe_entrance_lng is not None else zone.longitude
    )
    gmaps_url, osm_url = _build_external_urls(
        payload.origin_lat, payload.origin_lng, entrance_lat, entrance_lng
    )

    osrm_route = fetch_osrm_route(
        payload.origin_lat, payload.origin_lng, entrance_lat, entrance_lng
    )

    if osrm_route:
        raw_steps = []
        for leg in osrm_route.get("legs", []):
            for step in leg.get("steps", []):
                maneuver = step.get("maneuver", {})
                mtype = maneuver.get("type", "continue")
                mod = maneuver.get("modifier", "")
                road = step.get("name") or "local road"
                # Safety check: exclude/flag private-named paths if encountered
                if "private" in road.lower():
                    continue
                instr = f"{mtype} {mod} onto {road}".strip()
                raw_steps.append(
                    RouteStepOut(
                        instruction=instr,
                        distance_m=round(float(step.get("distance", 0.0)), 1),
                        duration_s=round(float(step.get("duration", 0.0)), 1),
                    )
                )

        return RouteResponse(
            zone_id=zone.id,
            zone_name=zone.zone_name,
            locality=zone.locality,
            entrance_lat=entrance_lat,
            entrance_lng=entrance_lng,
            distance_km=round(float(osrm_route.get("distance", 0.0)) / 1000.0, 2),
            duration_minutes=round(float(osrm_route.get("duration", 0.0)) / 60.0, 1),
            route_source="osrm",
            geometry=osrm_route["geometry"],
            steps=raw_steps,
            google_maps_url=gmaps_url,
            osm_directions_url=osm_url,
            access_safety_notice=(
                "Routed to designated zone entrance via OSRM public roads. "
                "Verify local traffic signage before entering."
            ),
            is_simulated=zone.is_simulated,
        )

    # Graceful fallback when OSRM is unreachable / offline
    straight_km = _haversine_km(
        payload.origin_lat, payload.origin_lng, entrance_lat, entrance_lng
    )
    est_road_km = round(max(0.1, straight_km * 1.28), 2)
    est_mins = round(max(1.0, (est_road_km / 22.0) * 60.0), 1)
    mid_lat = (payload.origin_lat + entrance_lat) / 2.0 + 0.0012
    mid_lng = (payload.origin_lng + entrance_lng) / 2.0 + 0.0015

    return RouteResponse(
        zone_id=zone.id,
        zone_name=zone.zone_name,
        locality=zone.locality,
        entrance_lat=entrance_lat,
        entrance_lng=entrance_lng,
        distance_km=est_road_km,
        duration_minutes=est_mins,
        route_source="fallback_estimate",
        geometry={
            "type": "LineString",
            "coordinates": [
                [payload.origin_lng, payload.origin_lat],
                [mid_lng, mid_lat],
                [entrance_lng, entrance_lat],
            ],
        },
        steps=[
            RouteStepOut(
                instruction=(
                    "OSRM routing server unavailable — displaying estimated path to "
                    "verified entrance. Use external navigation fallback for turn-by-turn."
                ),
                distance_m=round(est_road_km * 1000.0, 1),
                duration_s=round(est_mins * 60.0, 1),
            )
        ],
        google_maps_url=gmaps_url,
        osm_directions_url=osm_url,
        access_safety_notice=(
            "OSRM server unreachable; use External Navigation Fallback and obey on-site "
            "signage. Restricted/private paths are excluded."
        ),
        is_simulated=zone.is_simulated,
    )
