"""
Authoritative state-machine and session expiry rules for PARKMIND.

Canonical ParkingZone statuses:
- available: Recent reliable evidence indicates available spaces.
- occupied: Active parking sessions or corroborated reports indicate occupancy.
- vacating_soon: A user has reported that they are leaving.
- unknown: Data is stale, missing, or conflicting (or expired session needs confirmation).
- restricted: Parking is not legally permitted or public access is unverified.
"""

from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import Notification, ParkingReport, ParkingSession, ParkingZone

GRACE_PERIOD_MINUTES = 30
DEFAULT_STALE_MINUTES = 45


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def is_zone_restricted(zone: ParkingZone) -> bool:
    return (
        zone.parking_status == "restricted"
        or zone.legal_verification_status
        in ("RESTRICTED_UNVERIFIED", "suspended", "revoked")
    )


def has_independent_vacancy_confirmation(
    db: Session,
    zone: ParkingZone,
    since: datetime,
) -> bool:
    """
    Returns True only if independent reliable evidence recorded AFTER `since`
    confirms vacancy (e.g. corroborated/verified availability report or newer zone telemetry).
    """
    since_utc = _ensure_utc(since)
    recent_reports = db.scalars(
        select(ParkingReport).where(
            ParkingReport.zone_id == zone.id,
            ParkingReport.report_type.in_(["available", "availability_update"]),
            ParkingReport.created_at > since_utc,
        )
    ).all()

    verified_avail = any(r.moderation_status == "verified" for r in recent_reports)
    corroborated_avail = len({r.user_id for r in recent_reports}) >= 2
    return verified_avail or corroborated_avail


def evaluate_session_expiries(
    db: Session,
    now: Optional[datetime] = None,
) -> dict[str, int]:
    """
    Enforces the Session Expiry Rule:
    1. When a session reaches expected_end_at -> transition to `grace_period` (30 mins).
    2. After grace_ends_at -> expire the user's session (`expired`), do NOT
       automatically mark the parking zone `available`, and set the zone to
       `unknown` (needs confirmation) unless independent reliable evidence confirms vacancy.
    """
    current_time = _ensure_utc(now or datetime.now(timezone.utc))
    active_sessions = (
        db.scalars(
            select(ParkingSession)
            .options(joinedload(ParkingSession.zone).joinedload(ParkingZone.capacity_record))
            .where(ParkingSession.status.in_(["active", "grace_period"]))
            .execution_options(populate_existing=True)
        )
        .unique()
        .all()
    )

    entered_grace = 0
    expired_count = 0

    for sess in active_sessions:
        expected_end = _ensure_utc(sess.expected_end_at)
        grace_end = _ensure_utc(sess.grace_ends_at)

        if current_time >= grace_end:
            sess.status = "expired"
            sess.ended_at = grace_end
            started = _ensure_utc(sess.started_at)
            sess.duration_minutes = max(1, int((grace_end - started).total_seconds() // 60))
            expired_count += 1

            zone = sess.zone
            if zone and not is_zone_restricted(zone):
                confirmed = has_independent_vacancy_confirmation(db, zone, expected_end)
                if not confirmed:
                    zone.parking_status = "unknown"
                    zone.status_reason = (
                        "Session grace period expired; zone set to UNKNOWN pending confirmation."
                    )
                    zone.last_updated_at = current_time

            db.add(
                Notification(
                    user_id=sess.user_id,
                    title="Parking Session Expired",
                    message=(
                        f"Your 30-minute grace period at {sess.zone.zone_name} has ended. "
                        "Zone status requires confirmation."
                    ),
                    category="session",
                    is_read=False,
                    is_simulated=sess.is_simulated,
                )
            )
        elif current_time >= expected_end and sess.status == "active":
            sess.status = "grace_period"
            entered_grace += 1
            db.add(
                Notification(
                    user_id=sess.user_id,
                    title="30-Minute Grace Period Started",
                    message=(
                        f"Expected end time reached at {sess.zone.zone_name}. "
                        "Extend parking time or tap 'I'm leaving' within 30 minutes."
                    ),
                    category="session",
                    is_read=False,
                    is_simulated=sess.is_simulated,
                )
            )

    if entered_grace or expired_count:
        db.commit()

    return {"entered_grace": entered_grace, "expired": expired_count}


def mark_stale_zones_unknown(
    db: Session,
    stale_minutes: int = DEFAULT_STALE_MINUTES,
    now: Optional[datetime] = None,
) -> int:
    current_time = _ensure_utc(now or datetime.now(timezone.utc))
    cutoff = current_time - timedelta(minutes=stale_minutes)
    zones = db.scalars(
        select(ParkingZone)
        .where(
            ParkingZone.is_active.is_(True),
            ParkingZone.parking_status != "restricted",
            ParkingZone.parking_status != "unknown",
        )
        .execution_options(populate_existing=True)
    ).all()

    marked = 0
    for zone in zones:
        if _ensure_utc(zone.last_updated_at) < cutoff:
            zone.parking_status = "unknown"
            zone.status_reason = f"Telemetry older than {stale_minutes} minutes (stale)."
            marked += 1

    if marked:
        db.commit()
    return marked


def apply_report_transition(
    db: Session,
    zone: ParkingZone,
    report: ParkingReport,
    now: Optional[datetime] = None,
) -> None:
    """
    Applies deterministic status transition rules when a user submits a report.
    """
    current_time = _ensure_utc(now or datetime.now(timezone.utc))

    if is_zone_restricted(zone):
        zone.parking_status = "restricted"
        zone.status_reason = (
            "Parking is restricted or public access unverified; user reports cannot unlock."
        )
        return

    rtype = report.report_type

    if rtype in ("incorrect_info", "unverified_zone"):
        zone.parking_status = "unknown"
        zone.status_reason = "Incorrect information reported — needs confirmation."
        zone.last_updated_at = current_time
        return

    if rtype == "vacating_soon":
        zone.parking_status = "vacating_soon"
        zone.status_reason = "A user reported that they are leaving soon."
        zone.last_updated_at = current_time
        return

    if rtype in ("occupied", "full_lot"):
        # Check recent independent occupied reports or active sessions
        recent_occ_cutoff = current_time - timedelta(minutes=45)
        recent_occ_reports = db.scalars(
            select(ParkingReport).where(
                ParkingReport.zone_id == zone.id,
                ParkingReport.report_type.in_(["occupied", "full_lot"]),
                ParkingReport.created_at >= recent_occ_cutoff,
            )
        ).all()
        unique_reporters = {r.user_id for r in recent_occ_reports}

        active_sessions = db.scalars(
            select(ParkingSession).where(
                ParkingSession.zone_id == zone.id,
                ParkingSession.status.in_(["active", "grace_period"]),
            )
        ).all()

        if len(unique_reporters) >= 2 or len(active_sessions) > 0 or zone.estimated_free_spaces <= 1:
            zone.estimated_free_spaces = 0
            zone.parking_status = "occupied"
            zone.status_reason = "Corroborated occupancy reports or active sessions."
        else:
            # Single report conflicts with existing available spaces -> UNKNOWN
            zone.parking_status = "unknown"
            zone.status_reason = (
                "Conflicting evidence: occupied reported while spaces marked available."
            )
        zone.last_updated_at = current_time
        return

    if rtype in ("available", "availability_update"):
        recent_occ_cutoff = current_time - timedelta(minutes=15)
        recent_occ = db.scalars(
            select(ParkingReport).where(
                ParkingReport.zone_id == zone.id,
                ParkingReport.report_type.in_(["occupied", "full_lot"]),
                ParkingReport.created_at >= recent_occ_cutoff,
            )
        ).all()
        if len({r.user_id for r in recent_occ}) >= 2:
            zone.parking_status = "unknown"
            zone.status_reason = (
                "Conflicting recent reports (occupied vs available) — needs confirmation."
            )
        else:
            spaces = (
                report.reported_free_spaces
                if report.reported_free_spaces is not None and report.reported_free_spaces > 0
                else max(1, zone.estimated_free_spaces or 1)
            )
            zone.estimated_free_spaces = min(zone.estimated_capacity, spaces)
            zone.parking_status = "available"
            zone.status_reason = "Recent user report indicates available spaces."
        zone.last_updated_at = current_time

