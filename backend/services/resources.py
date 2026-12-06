"""Load shared resources once at startup.

The model and metadata are loaded with the EXISTING loaders in
`src.models.predict`, then passed into `predict_with_flags()` on every request.
That avoids re-reading the pickle per request while keeping all validation
inside the existing prediction function.

Missing files don't crash the server: the API starts in a "degraded" state,
/api/health reports the problem, and affected endpoints return 503.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pandas as pd

from src.config import METADATA_PATH, MODEL_PATH, REPORTS_DIR, VALIDATED_DATA_PATH

FEATURE_IMPORTANCE_PATH = REPORTS_DIR / "feature_importance.csv"
from src.data.load_data import sha256_file
from src.models.predict import load_metadata, load_model


@dataclass
class Resources:
    model: Any = None
    metadata: dict | None = None
    dataset: pd.DataFrame | None = None
    dataset_hash_matches_metadata: bool | None = None
    # Optional training report (Random Forest permutation importance); absent is not a problem.
    feature_importance: pd.DataFrame | None = None
    problems: list[str] = field(default_factory=list)

    @property
    def healthy(self) -> bool:
        return self.model is not None and self.metadata is not None and self.dataset is not None


def load_resources(
    model_path: Path = MODEL_PATH,
    metadata_path: Path = METADATA_PATH,
    data_path: Path = VALIDATED_DATA_PATH,
    importance_path: Path = FEATURE_IMPORTANCE_PATH,
) -> Resources:
    res = Resources()

    try:
        res.metadata = load_metadata(metadata_path)
    except (FileNotFoundError, ValueError) as exc:
        res.problems.append(f"Model metadata unavailable: {exc}")

    try:
        res.model = load_model(model_path)
    except FileNotFoundError as exc:
        res.problems.append(f"Model unavailable: {exc}")
    except Exception as exc:  # e.g. incompatible scikit-learn version
        res.problems.append(f"Model could not be loaded: {type(exc).__name__}: {exc}")

    try:
        if not Path(data_path).exists():
            raise FileNotFoundError(f"{data_path} not found. Run `python -m src.data.clean_data`.")
        res.dataset = pd.read_csv(data_path)
        if res.metadata is not None:
            expected = res.metadata.get("data", {}).get("processed_file_sha256")
            if expected:
                res.dataset_hash_matches_metadata = sha256_file(data_path) == expected
                if not res.dataset_hash_matches_metadata:
                    res.problems.append(
                        "Processed dataset differs from the one recorded in model metadata; "
                        "retrain with `python -m src.models.train`."
                    )
    except FileNotFoundError as exc:
        res.problems.append(f"Dataset unavailable: {exc}")

    if Path(importance_path).exists():
        try:
            table = pd.read_csv(importance_path, index_col=0)
            if {"RF_permutation_mean", "RF_permutation_std"} <= set(table.columns):
                res.feature_importance = table
        except (OSError, ValueError, pd.errors.ParserError):
            res.feature_importance = None

    return res
