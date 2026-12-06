"""Thin wrapper around the existing, validated `predict_with_flags()`.

No prediction or validation logic is re-implemented here: we build a one-row
DataFrame in the metadata's feature order and hand it, with the preloaded
model and metadata, to `predict_with_flags()`. Its warnings are captured and
returned to the client.
"""

from __future__ import annotations

import warnings

import pandas as pd

from src.models.predict import OutsideTrainingRangeWarning, predict_with_flags


def disclaimer(metadata: dict) -> str:
    rmse = metadata["primary_performance"]["RMSE_mean"]
    return (
        "Educational prototype only. Predictions are estimates from a limited research dataset and must "
        "not be used for diagnosis, screening, treatment, or hearing-aid settings. The model's "
        f"cross-validation RMSE is approximately {rmse:.2f} percentage points, and errors can be "
        "substantially larger for some records."
    )


def run_prediction(values: dict[str, float], model, metadata: dict) -> dict:
    """Return the prediction, flags and captured warnings.

    Raises whatever predict_with_flags raises (InputValidationError, KeyError,
    FileNotFoundError); the router maps those to HTTP errors.
    """
    features = metadata["selected_features"]
    frame = pd.DataFrame([{name: values[name] for name in features}], columns=features)

    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always", OutsideTrainingRangeWarning)
        result = predict_with_flags(frame, model=model, metadata=metadata)

    row = result.iloc[0]
    columns = [c for c in str(row["Outside_Training_Range_Columns"]).split(";") if c]
    return {
        "predicted_speech_discrimination_right_pct": float(row["Predicted_Speech_Discrimination_Right_Pct"]),
        "outside_training_range": bool(row["Outside_Training_Range"]),
        "outside_training_range_columns": columns,
        "warnings": [str(w.message) for w in caught if issubclass(w.category, OutsideTrainingRangeWarning)],
    }
