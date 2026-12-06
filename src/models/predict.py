"""Generate predictions with the saved model - with strict input validation.

Educational use only - the output is NOT a clinical assessment.

Validation rules (inputs are never silently changed):
* The model metadata file must exist (it defines the expected features and
  the training ranges). Missing metadata is an error.
* All required feature columns must be present, with exactly the model's
  names and in exactly the model's order.
* Unknown extra columns are rejected (the CLI can pass them through with
  --allow-extra-columns; they are never used by the model).
* Values must be numeric (not text, not True/False), finite and non-missing.
* Age must be 0-120 years; thresholds must be -10 to 120 dB HL.
  Anything outside these limits is rejected, not clipped.
* Values inside those limits but outside the range seen in training are
  allowed, but produce an OutsideTrainingRangeWarning and are flagged
  per row by `predict_with_flags`.

Examples:
    python -m src.models.predict --example
    python -m src.models.predict --input my_records.csv --output predictions.csv
"""

from __future__ import annotations

import argparse
import json
import warnings
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from src.config import FEATURE_COLUMNS, METADATA_PATH, MODEL_PATH
from src.models.evaluate import clip_predictions

AGE_LIMITS = (0, 120)
THRESHOLD_LIMITS_DB = (-10, 120)

EXAMPLE_RECORD = {
    "Age": 45, "AC_250_Right": 20, "AC_500_Right": 20, "AC_1000_Right": 25,
    "AC_2000_Right": 30, "AC_4000_Right": 40, "AC_8000_Right": 45,
    "BC_500_Right": 15, "BC_1000_Right": 20, "BC_2000_Right": 25, "BC_4000_Right": 35,
}


class InputValidationError(ValueError):
    """Raised when prediction inputs are missing, malformed or impossible."""


class OutsideTrainingRangeWarning(UserWarning):
    """Input is valid but outside the range of values the model was trained on."""


# --------------------------------------------------------------------------
# Artifacts
# --------------------------------------------------------------------------
def load_metadata(path: Path | None = None) -> dict:
    """Load model metadata; fail clearly if it is missing."""
    path = Path(path if path is not None else METADATA_PATH)  # resolved at call time
    if not path.exists():
        raise FileNotFoundError(
            f"Model metadata not found at {path}. It is required for input validation. "
            "Run `python -m src.models.train` to create it."
        )
    return json.loads(path.read_text())


def load_model(path: Path | None = None):
    """Load the trained estimator saved by `src.models.train` (only load trusted files)."""
    path = Path(path if path is not None else MODEL_PATH)
    if not path.exists():
        raise FileNotFoundError(f"No model at {path}. Run `python -m src.models.train` first.")
    return joblib.load(path)


def expected_features(metadata: dict, model=None) -> list[str]:
    """Feature names/order from metadata, cross-checked against the model and config."""
    features = list(metadata.get("selected_features", []))
    if not features:
        raise InputValidationError("Metadata has no 'selected_features'.")
    if features != FEATURE_COLUMNS:
        raise InputValidationError("Metadata features do not match src/config.py FEATURE_COLUMNS.")
    model_names = getattr(model, "feature_names_in_", None)
    if model_names is not None and list(model_names) != features:
        raise InputValidationError("Saved model was trained with different features than the metadata lists.")
    return features


# --------------------------------------------------------------------------
# Validation
# --------------------------------------------------------------------------
def _rows(mask: pd.Series) -> list[int]:
    return mask[mask].index.tolist()


def validate_input(
    df: pd.DataFrame, metadata: dict | None = None, model=None, allow_extra_columns: bool = False
) -> pd.DataFrame:
    """Return the feature columns (model order) or raise InputValidationError / KeyError."""
    if not isinstance(df, pd.DataFrame):
        raise InputValidationError("Input must be a pandas DataFrame with named columns.")
    if df.empty:
        raise InputValidationError("Input has no rows.")
    metadata = metadata if metadata is not None else load_metadata()
    features = expected_features(metadata, model)

    missing = [c for c in features if c not in df.columns]
    if missing:
        raise KeyError(f"Input is missing required columns: {missing}")

    extra = [c for c in df.columns if c not in features]
    if extra and not allow_extra_columns:
        raise InputValidationError(f"Unexpected columns: {extra}. Expected exactly: {features}")

    present_order = [c for c in df.columns if c in features]
    if present_order != features:
        raise InputValidationError(
            f"Feature columns are in the wrong order.\n  expected: {features}\n  received: {present_order}"
        )

    X = df[features]
    for col in features:
        if pd.api.types.is_bool_dtype(X[col]) or not pd.api.types.is_numeric_dtype(X[col]):
            raise InputValidationError(f"Column '{col}' must be numeric (got dtype {X[col].dtype}).")
    bad = [c for c in features if X[c].isna().any() or not np.isfinite(X[c].to_numpy(dtype=float)).all()]
    if bad:
        raise InputValidationError(f"Missing or non-finite values in columns: {bad}")

    errors = []
    lo, hi = AGE_LIMITS
    age_bad = ~X["Age"].between(lo, hi)
    if age_bad.any():
        errors.append(f"Age must be between {lo} and {hi} years (rows {_rows(age_bad)}).")
    lo, hi = THRESHOLD_LIMITS_DB
    for col in features:
        if col == "Age":
            continue
        th_bad = ~X[col].between(lo, hi)
        if th_bad.any():
            errors.append(f"{col} must be between {lo} and {hi} dB HL (rows {_rows(th_bad)}).")
    if errors:
        raise InputValidationError("Impossible input values:\n  " + "\n  ".join(errors))

    return X.astype(float)


def outside_training_range(X: pd.DataFrame, metadata: dict) -> pd.DataFrame:
    """Boolean frame: True where a value lies outside the training-data range."""
    ranges = metadata.get("feature_input_ranges_in_training_data")
    if not ranges:
        raise InputValidationError("Metadata has no 'feature_input_ranges_in_training_data'.")
    return pd.DataFrame(
        {c: (X[c] < ranges[c][0]) | (X[c] > ranges[c][1]) for c in X.columns}, index=X.index
    )


# --------------------------------------------------------------------------
# Prediction
# --------------------------------------------------------------------------
def predict_with_flags(
    df: pd.DataFrame, model=None, metadata: dict | None = None, allow_extra_columns: bool = False
) -> pd.DataFrame:
    """Predictions plus per-row out-of-training-range flags.

    Returns a DataFrame (same index as `df`) with:
      Predicted_Speech_Discrimination_Right_Pct, Outside_Training_Range,
      Outside_Training_Range_Columns
    """
    metadata = metadata if metadata is not None else load_metadata()
    model = model if model is not None else load_model()
    X = validate_input(df, metadata, model, allow_extra_columns)

    flags = outside_training_range(X, metadata)
    if flags.to_numpy().any():
        cols = flags.columns[flags.any()].tolist()
        warnings.warn(
            f"Values outside the training range in {cols}; predictions there are extrapolations.",
            OutsideTrainingRangeWarning, stacklevel=2,
        )

    return pd.DataFrame({
        "Predicted_Speech_Discrimination_Right_Pct": clip_predictions(model.predict(X)),
        "Outside_Training_Range": flags.any(axis=1),
        "Outside_Training_Range_Columns": flags.apply(lambda r: ";".join(r.index[r]), axis=1),
    }, index=df.index)


def predict(df: pd.DataFrame, model=None, metadata: dict | None = None) -> np.ndarray:
    """Predicted right-ear speech discrimination in percent (0-100)."""
    return predict_with_flags(df, model, metadata)["Predicted_Speech_Discrimination_Right_Pct"].to_numpy()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--input", type=Path, help="CSV file with the required feature columns, in model order")
    group.add_argument("--example", action="store_true", help="Predict for a built-in example record")
    parser.add_argument("--output", type=Path, help="Where to write a CSV with predictions")
    parser.add_argument("--allow-extra-columns", action="store_true",
                        help="Pass non-feature columns (e.g. an ID) through to the output unchanged")
    args = parser.parse_args()

    df = pd.DataFrame([EXAMPLE_RECORD]) if args.example else pd.read_csv(args.input)
    try:
        result = predict_with_flags(df, allow_extra_columns=args.allow_extra_columns)
    except (InputValidationError, KeyError, FileNotFoundError) as exc:
        raise SystemExit(f"Prediction refused: {exc}") from None

    out = pd.concat([df, result.round({"Predicted_Speech_Discrimination_Right_Pct": 1})], axis=1)
    if args.output:
        out.to_csv(args.output, index=False)
        print(f"Saved {len(out)} predictions to {args.output}")
    else:
        print(out.to_string(index=False))
    meta = load_metadata()
    perf = meta["primary_performance"]
    print(f"\nTypical error (cross-validated): MAE ~{perf['MAE_mean']:.1f}, RMSE ~{perf['RMSE_mean']:.1f} points.")
    print("Educational prototype - not a medical assessment.")


if __name__ == "__main__":
    main()
