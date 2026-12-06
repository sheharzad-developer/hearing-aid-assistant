"""Health, overview and model-metadata endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from backend.dependencies import get_resources, require_metadata
from backend.schemas import HealthResponse, ModelMetadataResponse, OverviewResponse
from backend.services.resources import Resources
from src.config import AC_FREQUENCIES, BC_FREQUENCIES
from src.models.predict import AGE_LIMITS, EXAMPLE_RECORD, THRESHOLD_LIMITS_DB

router = APIRouter(prefix="/api", tags=["info"])


def _cv(metadata: dict) -> dict:
    p = metadata["primary_performance"]
    keys = ("MAE_mean", "MAE_std", "RMSE_mean", "RMSE_std", "R2_mean", "R2_std", "n_folds", "description", "note")
    return {k: p[k] for k in keys}


@router.get("/health", response_model=HealthResponse)
def health(res: Resources = Depends(get_resources)):
    return {
        "status": "ok" if res.healthy and not res.problems else "degraded",
        "model_loaded": res.model is not None,
        "metadata_loaded": res.metadata is not None,
        "dataset_loaded": res.dataset is not None,
        "dataset_hash_matches_metadata": res.dataset_hash_matches_metadata,
        "problems": res.problems,
    }


@router.get("/overview", response_model=OverviewResponse)
def overview(res: Resources = Depends(get_resources)):
    meta = res.metadata
    raw = None
    if meta is not None:
        raw = meta.get("data", {}).get("raw_dimensions", {}).get("right_sheet", [None])[0]
    total = len(res.dataset) if res.dataset is not None else 0
    return {
        "total_records": total,
        "raw_records": raw,
        "excluded_records": (raw - total) if (raw is not None and res.dataset is not None) else None,
        "source": "Mendeley Data, DOI 10.17632/662j59nd4r.1 (CC BY 4.0) - Meltem Hospital, Istanbul",
        "participant_ids_available": False,
        "ear_measurements": {
            "ears": ["Right", "Left"],
            "air_conduction_hz": AC_FREQUENCIES,
            "bone_conduction_hz": BC_FREQUENCIES,
            "other_measures": [
                "Air-conduction pure-tone average (500/1000/2000 Hz)",
                "Bone-conduction pure-tone average (500/1000/2000 Hz)",
                "Speech reception threshold",
                "Most comfortable level",
                "Speech discrimination score",
            ],
        },
        "model_type": meta["model_type"] if meta else None,
        "runner_up_model": meta.get("model_selection", {}).get("runner_up") if meta else None,
        "model_features": list(meta["selected_features"]) if meta else None,
        "cv_metrics": _cv(meta) if meta else None,
        "limitations": meta.get("limitations", []) if meta else [],
    }


def _model_comparison(meta: dict) -> list[dict]:
    rows = []
    for name, m in meta.get("cv_all_models", {}).items():
        rows.append({
            "model": name,
            "cv_mae": m["CV_MAE_mean"],
            "cv_rmse": m["CV_RMSE_mean"],
            "cv_rmse_std": m["CV_RMSE_std"],
            "cv_r2": m["CV_R2_mean"],
            "is_baseline": name.lower().startswith("baseline"),
            "is_selected": name == meta["model_type"],
        })
    return sorted(rows, key=lambda r: r["cv_rmse"])


def _feature_sets(meta: dict) -> list[dict]:
    table = meta.get("diagnostics", {}).get("feature_set_comparison_cv", {})
    return [
        {
            "feature_set": name,
            "cv_mae": m["CV_MAE_mean"],
            "cv_rmse": m["CV_RMSE_mean"],
            "cv_rmse_std": m["CV_RMSE_std"],
            "cv_r2": m["CV_R2_mean"],
        }
        for name, m in table.items()
    ]


def _feature_importance(res: Resources) -> dict | None:
    table = res.feature_importance
    if table is None:
        return None
    items = [
        {"feature": str(f), "permutation_mean": float(r["RF_permutation_mean"]), "permutation_std": float(r["RF_permutation_std"])}
        for f, r in table.iterrows()
    ]
    items.sort(key=lambda i: i["permutation_mean"], reverse=True)
    return {
        "model": "Random Forest",
        "method": "Permutation importance on the holdout test set (mean drop in R² when a feature is shuffled, 30 repeats)",
        "note": (
            "Computed for the Random Forest (the runner-up model), not the selected model. Importance shows what "
            "the model relies on, not what causes speech-discrimination differences; correlated inputs share credit."
        ),
        "items": items,
    }


@router.get("/model/metadata", response_model=ModelMetadataResponse)
def model_metadata(res: Resources = Depends(get_resources)):
    meta = require_metadata(res)
    holdout = meta["secondary_holdout_test"]
    return {
        "model_type": meta["model_type"],
        "estimator": meta["estimator"],
        "hyperparameters": meta["hyperparameters"],
        "target_variable": meta["target_variable"],
        "target_unit": meta["target_unit"],
        "selected_features": meta["selected_features"],
        "feature_input_ranges_in_training_data": meta["feature_input_ranges_in_training_data"],
        "input_limits": {"age": AGE_LIMITS, "threshold_db_hl": THRESHOLD_LIMITS_DB},
        "primary_performance": _cv(meta),
        "secondary_holdout_test": holdout["selected_model"],
        "secondary_holdout_note": holdout["description"],
        "runner_up_model": meta.get("model_selection", {}).get("runner_up"),
        "selection_margin_rmse": meta.get("model_selection", {}).get("margin_rmse_points"),
        "training_date_utc": meta["training_date_utc"],
        "train_records": meta.get("data", {}).get("train_records"),
        "model_comparison": _model_comparison(meta),
        "selection_rule": meta.get("model_selection", {}).get("rule"),
        "selection_note": meta.get("model_selection", {}).get("note"),
        "holdout_baseline": holdout.get("baseline"),
        "feature_set_comparison": _feature_sets(meta),
        "feature_set_note": meta.get("diagnostics", {}).get("note"),
        "feature_importance": _feature_importance(res),
        "limitations": meta.get("limitations", []),
        "example_input": {k: float(v) for k, v in EXAMPLE_RECORD.items()},
        "environment": meta.get("environment", {}),
    }
