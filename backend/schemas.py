"""Pydantic request/response schemas for the Hearing Assistant API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# strict=True: rejects strings ("45") and booleans; allow_inf_nan=False:
# rejects Infinity/NaN. Range limits are enforced by the existing
# predict_with_flags() so the rules live in exactly one place.
StrictNumber = Field(strict=True, allow_inf_nan=False)


# ---------------------------------------------------------------- errors
class ErrorDetail(BaseModel):
    field: str | None = None
    message: str


class ErrorBody(BaseModel):
    code: str
    message: str
    details: list[ErrorDetail] = []


class ErrorResponse(BaseModel):
    error: ErrorBody


# ---------------------------------------------------------------- health
class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    model_loaded: bool
    metadata_loaded: bool
    dataset_loaded: bool
    dataset_hash_matches_metadata: bool | None
    problems: list[str]


# ---------------------------------------------------------------- model
class CVMetrics(BaseModel):
    MAE_mean: float
    MAE_std: float
    RMSE_mean: float
    RMSE_std: float
    R2_mean: float
    R2_std: float
    n_folds: int
    description: str
    note: str


class HoldoutMetrics(BaseModel):
    MAE: float
    MSE: float
    RMSE: float
    R2: float


class ModelComparisonRow(BaseModel):
    model: str
    cv_mae: float
    cv_rmse: float
    cv_rmse_std: float
    cv_r2: float
    is_baseline: bool
    is_selected: bool


class FeatureSetRow(BaseModel):
    feature_set: str
    cv_mae: float
    cv_rmse: float
    cv_rmse_std: float
    cv_r2: float


class FeatureImportanceRow(BaseModel):
    feature: str
    permutation_mean: float
    permutation_std: float


class FeatureImportance(BaseModel):
    model: str
    method: str
    note: str
    items: list[FeatureImportanceRow]


class InputLimits(BaseModel):
    age: tuple[float, float]
    threshold_db_hl: tuple[float, float]


class ModelMetadataResponse(BaseModel):
    model_type: str
    estimator: str
    hyperparameters: dict
    target_variable: str
    target_unit: str
    selected_features: list[str]
    feature_input_ranges_in_training_data: dict[str, tuple[float, float]]
    input_limits: InputLimits
    primary_performance: CVMetrics
    secondary_holdout_test: HoldoutMetrics
    secondary_holdout_note: str
    runner_up_model: str | None
    selection_margin_rmse: float | None
    training_date_utc: str
    train_records: int | None
    model_comparison: list[ModelComparisonRow]
    selection_rule: str | None
    selection_note: str | None
    holdout_baseline: HoldoutMetrics | None
    feature_set_comparison: list[FeatureSetRow]
    feature_set_note: str | None
    feature_importance: FeatureImportance | None
    limitations: list[str]
    example_input: dict[str, float]
    environment: dict[str, str]


# ---------------------------------------------------------------- overview
class EarMeasurements(BaseModel):
    ears: list[str]
    air_conduction_hz: list[int]
    bone_conduction_hz: list[int]
    other_measures: list[str]


class OverviewResponse(BaseModel):
    total_records: int
    raw_records: int | None
    excluded_records: int | None
    source: str
    participant_ids_available: bool
    ear_measurements: EarMeasurements
    model_type: str | None
    runner_up_model: str | None
    model_features: list[str] | None
    cv_metrics: CVMetrics | None
    limitations: list[str]


# ---------------------------------------------------------------- participants
class ParticipantSummary(BaseModel):
    source_excel_row: int
    age: float
    ac_pta_right: float
    bc_pta_right: float
    ac_pta_left: float
    bc_pta_left: float
    speech_discrimination_right_pct: float
    speech_discrimination_left_pct: float


class ParticipantPage(BaseModel):
    items: list[ParticipantSummary]
    total: int
    page: int
    page_size: int
    total_pages: int


class ThresholdPoint(BaseModel):
    frequency_hz: int
    db_hl: float


class EarAudiogram(BaseModel):
    air_conduction: list[ThresholdPoint]
    bone_conduction: list[ThresholdPoint]
    ac_pta: float
    bc_pta: float
    speech_reception_threshold: float
    most_comfortable_level: float
    speech_discrimination_pct: float


class AudiogramResponse(BaseModel):
    source_excel_row: int
    age: float
    measured: Literal[True] = True
    right: EarAudiogram
    left: EarAudiogram
    bone_conduction_not_measured_hz: list[int]
    used_in_model_training: bool | None
    model_input: dict[str, float]


# ---------------------------------------------------------------- prediction
class PredictionRequest(BaseModel):
    """Exactly the 11 model features, by their model names. Extra keys are rejected."""

    model_config = ConfigDict(extra="forbid")

    Age: float = StrictNumber
    AC_250_Right: float = StrictNumber
    AC_500_Right: float = StrictNumber
    AC_1000_Right: float = StrictNumber
    AC_2000_Right: float = StrictNumber
    AC_4000_Right: float = StrictNumber
    AC_8000_Right: float = StrictNumber
    BC_500_Right: float = StrictNumber
    BC_1000_Right: float = StrictNumber
    BC_2000_Right: float = StrictNumber
    BC_4000_Right: float = StrictNumber


class PredictionResponse(BaseModel):
    predicted_speech_discrimination_right_pct: float
    outside_training_range: bool
    outside_training_range_columns: list[str]
    warnings: list[str]
    cv_metrics: CVMetrics
    model_type: str
    disclaimer: str
