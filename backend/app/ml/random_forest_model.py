"""Scikit-learn Random Forest occupancy predictor for PARKMIND (STEP 3)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor

from app.ml.base import BaseParkingPredictor
from app.ml.features import FEATURE_COLUMNS, FEATURE_LABELS


class RandomForestParkingPredictor(BaseParkingPredictor):
    """Modular Random Forest regressor implementing BaseParkingPredictor."""

    model_name = "random_forest"
    model_version = "rf-nagpur-pilot-v1"

    def __init__(
        self,
        n_estimators: int = 120,
        max_depth: int = 12,
        min_samples_leaf: int = 3,
        random_state: int = 42,
    ) -> None:
        self._regressor = RandomForestRegressor(
            n_estimators=n_estimators,
            max_depth=max_depth,
            min_samples_leaf=min_samples_leaf,
            random_state=random_state,
            n_jobs=-1,
        )
        self._feature_names: list[str] = list(FEATURE_COLUMNS)
        self._is_fitted = False

    def fit(self, X: pd.DataFrame, y: Any) -> "RandomForestParkingPredictor":
        self._feature_names = list(X.columns)
        self._regressor.fit(X.to_numpy(dtype=float), np.asarray(y, dtype=float))
        self._is_fitted = True
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        if not self._is_fitted:
            raise RuntimeError("RandomForestParkingPredictor must be fitted before predict().")
        raw = self._regressor.predict(X.to_numpy(dtype=float))
        return np.clip(raw, 0.0, 100.0)

    def predict_with_uncertainty(self, X: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
        """Compute ensemble mean and per-sample std dev across decision trees."""
        if not self._is_fitted:
            raise RuntimeError(
                "RandomForestParkingPredictor must be fitted before predict_with_uncertainty()."
            )
        arr = X.to_numpy(dtype=float)
        tree_preds = np.vstack([est.predict(arr) for est in self._regressor.estimators_])
        mean_pred = np.clip(np.mean(tree_preds, axis=0), 0.0, 100.0)
        std_pred = np.std(tree_preds, axis=0)
        return mean_pred, std_pred

    def feature_importances(self) -> list[dict[str, Any]]:
        if not self._is_fitted:
            return []
        weights = self._regressor.feature_importances_
        items = [
            {
                "feature_key": name,
                "feature": FEATURE_LABELS.get(name, name),
                "importance_pct": round(float(weight) * 100.0, 2),
            }
            for name, weight in zip(self._feature_names, weights)
        ]
        items.sort(key=lambda item: item["importance_pct"], reverse=True)
        return items[:10]
