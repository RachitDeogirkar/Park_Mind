from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_optional_user
from app.database.session import get_db
from app.ml import prediction_pipeline
from app.models import ParkingZone, PredictionRecord, User
from app.schemas.prediction import (
    PredictionConfidenceOut,
    PredictionDetailOut,
    PredictionHistoryItem,
    PredictionRequest,
)

router = APIRouter(prefix="/predictions", tags=["ML Predictions"])


@router.post("/predict", response_model=PredictionDetailOut)
def request_parking_prediction(
    payload: PredictionRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
) -> PredictionDetailOut:
    _ = current_user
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

    result = prediction_pipeline.predict_zone(
        db,
        zone,
        horizon_minutes=payload.horizon_minutes,
    )

    record = PredictionRecord(
        zone_id=zone.id,
        horizon_minutes=result.horizon_minutes,
        predicted_occupancy_pct=result.predicted_occupancy_pct,
        predicted_free_spaces=result.predicted_free_spaces,
        confidence_score=result.confidence.confidence_score,
        model_version=result.model_version,
        is_simulated=zone.is_simulated,
        predicted_for=result.predicted_for,
        created_at=result.generated_at,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return PredictionDetailOut(
        prediction_id=record.id,
        zone_id=zone.id,
        zone_code=zone.zone_code,
        zone_name=zone.zone_name,
        locality=zone.locality,
        estimated_capacity=zone.estimated_capacity,
        horizon_minutes=result.horizon_minutes,
        predicted_occupancy_pct=result.predicted_occupancy_pct,
        predicted_free_spaces=result.predicted_free_spaces,
        expected_demand=result.expected_demand,
        baseline_occupancy_pct=result.baseline_occupancy_pct,
        model_name=result.model_name,
        model_version=result.model_version,
        data_status=result.data_status,
        predicted_for=result.predicted_for,
        generated_at=result.generated_at,
        confidence_score=result.confidence.confidence_score,
        confidence_level=result.confidence.confidence_level,
        uncertainty_margin_pct=result.confidence.uncertainty_margin_pct,
        confidence_justified=result.confidence.confidence_justified,
        justification_reason=result.confidence.justification_reason,
        is_simulated=result.is_simulated,
        accuracy_disclaimer=result.accuracy_disclaimer,
    )


@router.get("/history", response_model=list[PredictionHistoryItem])
def fetch_prediction_history(
    zone_id: Optional[int] = Query(default=None),
    limit: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
) -> list[PredictionHistoryItem]:
    stmt = (
        select(PredictionRecord)
        .options(joinedload(PredictionRecord.zone))
        .order_by(PredictionRecord.created_at.desc(), PredictionRecord.id.desc())
        .limit(limit)
    )
    if zone_id is not None:
        stmt = stmt.where(PredictionRecord.zone_id == zone_id)

    records = db.scalars(stmt).unique().all()
    items: list[PredictionHistoryItem] = []
    for rec in records:
        z = rec.zone
        if not z:
            continue
        actual_pct: Optional[float] = None
        if z.parking_status != "unknown" and z.estimated_capacity > 0:
            actual_pct = round(
                max(0.0, min(100.0, ((z.estimated_capacity - z.estimated_free_spaces) / z.estimated_capacity) * 100.0)),
                1,
            )
        items.append(
            PredictionHistoryItem(
                id=rec.id,
                zone_id=z.id,
                zone_code=z.zone_code,
                zone_name=z.zone_name,
                locality=z.locality,
                horizon_minutes=rec.horizon_minutes,
                predicted_occupancy_pct=rec.predicted_occupancy_pct,
                predicted_free_spaces=rec.predicted_free_spaces,
                actual_observed_occupancy_pct=actual_pct,
                confidence_score=rec.confidence_score,
                model_version=rec.model_version,
                predicted_for=rec.predicted_for,
                created_at=rec.created_at,
                is_simulated=rec.is_simulated,
            )
        )
    return items


@router.get("/confidence/{zone_id}", response_model=PredictionConfidenceOut)
def fetch_prediction_confidence(
    zone_id: int,
    horizon_minutes: int = Query(default=30, ge=5, le=240),
    db: Session = Depends(get_db),
) -> PredictionConfidenceOut:
    zone = db.scalar(
        select(ParkingZone).where(
            ParkingZone.id == zone_id,
            ParkingZone.is_active.is_(True),
        )
    )
    if not zone:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Parking zone not found",
        )

    result = prediction_pipeline.predict_zone(db, zone, horizon_minutes=horizon_minutes)
    return PredictionConfidenceOut(
        zone_id=zone.id,
        zone_code=zone.zone_code,
        zone_name=zone.zone_name,
        parking_status=zone.parking_status,
        confidence_score=result.confidence.confidence_score,
        confidence_level=result.confidence.confidence_level,
        uncertainty_margin_pct=result.confidence.uncertainty_margin_pct,
        confidence_justified=result.confidence.confidence_justified,
        justification_reason=result.confidence.justification_reason,
        data_status=result.data_status,
        model_version=result.model_version,
        last_updated_at=zone.last_updated_at,
        is_simulated=zone.is_simulated,
        accuracy_disclaimer=result.accuracy_disclaimer,
    )
