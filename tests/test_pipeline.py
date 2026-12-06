"""Tests for the hearing-assistant ML pipeline.

Run from the project folder:
    python -m pytest
"""

from __future__ import annotations

import json
import shutil
import warnings

import joblib
import numpy as np
import pandas as pd
import pytest
from sklearn.base import BaseEstimator, RegressorMixin, clone
from sklearn.ensemble import RandomForestRegressor

from src.config import FEATURE_COLUMNS, METADATA_PATH, MODEL_PATH, RAW_DATA_PATH, TARGET_COLUMN, VALIDATED_DATA_PATH
from src.data.clean_data import (
    SOURCE_ROW_COLUMN,
    build_validated_dataset,
    check_row_alignment,
    combine_ears,
    ensure_validated_dataset,
    find_exact_duplicates,
)
from src.data.load_data import load_raw_sheets, sha256_file, translate_column, verify_sha256
from src.features.build_features import build_features
from src.models.evaluate import CLIPPED_SCORING, clip_predictions, regression_metrics
from src.models.predict import (
    EXAMPLE_RECORD,
    InputValidationError,
    OutsideTrainingRangeWarning,
    load_metadata,
    predict,
    predict_with_flags,
    validate_input,
)
from src.models.train import (
    CeilingStratifiedKFold,
    load_model_data,
    make_models,
    params_at_grid_edge,
    split_data,
)

needs_raw = pytest.mark.skipif(not RAW_DATA_PATH.exists(), reason="raw Excel file not available")
needs_artifacts = pytest.mark.skipif(
    not (MODEL_PATH.exists() and METADATA_PATH.exists()), reason="run `python -m src.models.train` first"
)


@pytest.fixture(scope="module")
def validated():
    df, report, excluded = build_validated_dataset()
    return df, report, excluded


@pytest.fixture
def example_df():
    return pd.DataFrame([EXAMPLE_RECORD])


@pytest.fixture(scope="module")
def toy_model():
    """Small model trained on synthetic data with the real feature names."""
    rng = np.random.default_rng(0)
    X = pd.DataFrame(rng.integers(5, 60, size=(40, len(FEATURE_COLUMNS))), columns=FEATURE_COLUMNS)
    return RandomForestRegressor(n_estimators=10, random_state=0).fit(X, rng.uniform(0, 100, size=40))


@pytest.fixture
def toy_metadata():
    return {
        "selected_features": FEATURE_COLUMNS,
        "feature_input_ranges_in_training_data": {c: [0.0, 90.0] for c in FEATURE_COLUMNS},
    }


class ConstantModel(RegressorMixin, BaseEstimator):
    """Model that always predicts the same value (for clipping tests)."""

    feature_names_in_ = np.array(FEATURE_COLUMNS)

    def __init__(self, value: float):
        self.value = value

    def fit(self, X, y):
        return self

    def predict(self, X):
        return np.full(len(X), self.value)


# --- Dataset loading -------------------------------------------------------
@needs_raw
def test_raw_sheets_load_with_expected_shape():
    right, left = load_raw_sheets()
    assert right.shape == (324, 16)
    assert left.shape == (324, 16)


def test_missing_file_raises(tmp_path):
    with pytest.raises(FileNotFoundError):
        load_raw_sheets(tmp_path / "nope.xlsx")


# --- Column naming ---------------------------------------------------------
@pytest.mark.parametrize(
    "turkish, english",
    [
        ("Yas", "Age"),
        ("Hava500Sag", "AC_500_Right"),
        ("Kemik4000Sol", "BC_4000_Left"),
        ("SafsesOrtalamaHavaSag", "AC_PTA_Right"),
        ("KonusmayiAyirtetmeSol", "Speech_Discrimination_Left"),
    ],
)
def test_translate_column(turkish, english):
    assert translate_column(turkish) == english


def test_translate_unknown_column_raises():
    with pytest.raises(ValueError):
        translate_column("Something")


@needs_raw
def test_validated_columns_are_consistent(validated):
    df, _, _ = validated
    assert list(df.columns[:2]) == [SOURCE_ROW_COLUMN, "Age"]
    for col in df.columns.drop([SOURCE_ROW_COLUMN, "Age"]):
        assert col.endswith(("_Right", "_Left")), col
    assert df.columns.is_unique


# --- Cleaning, exclusions, numbering ---------------------------------------
@needs_raw
def test_only_exact_duplicate_removed_with_unambiguous_rows(validated):
    df, report, excluded = validated
    assert report["rows_before"] == 324 and report["rows_after"] == len(df) == 323
    assert len(report["excluded_records"]) == 1
    rec = report["excluded_records"][0]
    assert (rec["excel_row_removed"], rec["exact_copy_of_excel_row"]) == (229, 228)
    assert "double entry" in rec["reason"]
    assert excluded[SOURCE_ROW_COLUMN].tolist() == [229]
    # Source rows: 2..325 except the removed 229
    assert df[SOURCE_ROW_COLUMN].tolist() == [r for r in range(2, 326) if r != 229]
    assert not df.drop(columns=SOURCE_ROW_COLUMN).duplicated().any()
    assert report["participant_ids_present"] is False


@needs_raw
def test_no_missing_values(validated):
    df, report, _ = validated
    assert report["missing_values_total"] == 0
    assert not df.isna().any().any()


@needs_raw
def test_young_age_records_flagged_not_removed(validated):
    df, report, _ = validated
    flagged = report["young_age_records"]["records"]
    assert [r["excel_row"] for r in flagged] == [2, 3]
    assert [r["age"] for r in flagged] == [1, 4]
    assert set(df.loc[df["Age"] < 6, SOURCE_ROW_COLUMN]) == {2, 3}


@needs_raw
def test_suspicious_values_flagged(validated):
    _, report, _ = validated
    flags = report["suspicious_value_flags"]
    assert flags["bc_exceeds_ac_by_more_than_10dB_Right"]  # known cases exist
    assert flags["sd_not_multiple_of_0.04_Right"]["excel_rows"] == [275]
    assert flags["thresholds_out_of_range"] == 0


def test_find_exact_duplicates():
    df = pd.DataFrame({"a": [1, 2, 1], "b": [3, 4, 3]})
    assert find_exact_duplicates(df) == [2]


def test_combine_refuses_mismatched_ages():
    right = pd.DataFrame({"Age": [10, 20], "AC_500_Right": [5, 5]})
    left = pd.DataFrame({"Age": [10, 99], "AC_500_Left": [5, 5]})
    with pytest.raises(ValueError):
        combine_ears(right, left)


def test_load_model_data_rejects_missing_values(monkeypatch, tmp_path):
    import src.models.train as train

    df = pd.DataFrame({c: [1.0, 2.0] for c in FEATURE_COLUMNS + [TARGET_COLUMN]})
    df.loc[0, "Age"] = np.nan
    path = tmp_path / "d.csv"
    df.to_csv(path, index=False)
    monkeypatch.setattr(train, "VALIDATED_DATA_PATH", path)
    with pytest.raises(ValueError):
        train.load_model_data()


# --- Ear pairing is computed, not hard-coded --------------------------------
@needs_raw
def test_pairing_supported_on_real_data(validated):
    _, report, _ = validated
    assert report["row_alignment"]["status"] == "supported"
    assert report["row_alignment"]["sort_order_note"]


@needs_raw
def test_pairing_conclusion_changes_when_rows_are_scrambled():
    right, left = load_raw_sheets()
    rng = np.random.default_rng(1)
    order = np.arange(len(left))
    for age in left["Age"].unique():  # shuffle within age so ages still match
        idx = np.flatnonzero(left["Age"].to_numpy() == age)
        order[idx] = rng.permutation(idx)
    scrambled = left.iloc[order].reset_index(drop=True)
    result = check_row_alignment(right, scrambled, n_permutations=50)
    assert result["ages_match_row_by_row"]
    assert result["status"] != "supported"


def test_pairing_rejected_when_ages_differ():
    right = pd.DataFrame({"Age": [10, 20, 30, 40], "AC_PTA_Right": [1, 2, 3, 4], "BC_PTA_Right": [1, 2, 3, 4]})
    left = pd.DataFrame({"Age": [10, 20, 30, 41], "AC_PTA_Left": [1, 2, 3, 4], "BC_PTA_Left": [1, 2, 3, 4]})
    assert check_row_alignment(right, left, n_permutations=10)["status"] == "not_paired"


# --- Dataset hashes and staleness --------------------------------------------
def test_verify_sha256_detects_change(tmp_path):
    f = tmp_path / "data.csv"
    f.write_text("a,b\n1,2\n")
    expected = sha256_file(f)
    verify_sha256(f, expected)  # unchanged: no error
    f.write_text("a,b\n1,3\n")
    with pytest.raises(ValueError, match="Hash mismatch"):
        verify_sha256(f, expected)


@needs_raw
@needs_artifacts
def test_metadata_hashes_match_current_files():
    data = load_metadata()["data"]
    verify_sha256(RAW_DATA_PATH, data["raw_file_sha256"])
    verify_sha256(VALIDATED_DATA_PATH, data["processed_file_sha256"])


@needs_raw
def test_stale_or_missing_processed_csv_is_rebuilt(tmp_path):
    csv = tmp_path / "validated.csv"
    _, status = ensure_validated_dataset(RAW_DATA_PATH, csv)
    assert status == "rebuilt_missing"
    _, status = ensure_validated_dataset(RAW_DATA_PATH, csv)
    assert status == "up_to_date"
    tampered = pd.read_csv(csv)
    tampered.loc[0, "AC_500_Right"] += 5
    tampered.to_csv(csv, index=False)
    df, status = ensure_validated_dataset(RAW_DATA_PATH, csv)
    assert status == "rebuilt_stale"
    assert df.loc[0, "AC_500_Right"] == tampered.loc[0, "AC_500_Right"] - 5


# --- Feature engineering ---------------------------------------------------
def _toy_record() -> pd.DataFrame:
    row = {"Age": 50, "AC_PTA_Right": 30, "AC_PTA_Left": 20}
    for ear, offset in (("Right", 0), ("Left", 5)):
        for f, (ac, bc) in {500: (30, 10), 1000: (40, 20), 2000: (50, 40), 4000: (60, 60)}.items():
            row[f"AC_{f}_{ear}"] = ac + offset
            row[f"BC_{f}_{ear}"] = bc
    return pd.DataFrame([row])


def test_air_bone_gap_and_averages():
    out = build_features(_toy_record())
    assert out.loc[0, "ABG_500_Right"] == 20
    assert out.loc[0, "ABG_4000_Right"] == 0
    assert out.loc[0, "Average_ABG_Right"] == pytest.approx((20 + 20 + 10 + 0) / 4)
    assert out.loc[0, "Average_ABG_Left"] == pytest.approx((25 + 25 + 15 + 5) / 4)
    assert out.loc[0, "PTA_Ear_Difference"] == 10


def test_features_keep_original_columns_and_skip_unmeasured_frequencies():
    df = _toy_record()
    out = build_features(df)
    assert set(df.columns) <= set(out.columns)
    assert "ABG_250_Right" not in out.columns and "ABG_8000_Right" not in out.columns


def test_abg_missing_bc_column_raises():
    with pytest.raises(KeyError):
        build_features(_toy_record().drop(columns="BC_2000_Left"))


# --- Train/test split, CV and leakage ----------------------------------------
@needs_raw
def test_features_exclude_target_and_derived_columns():
    X, y = load_model_data()
    assert list(X.columns) == FEATURE_COLUMNS
    forbidden = ("Speech_Discrimination", "PTA", "Left", "ABG", SOURCE_ROW_COLUMN)
    assert not any(k in c for c in X.columns for k in forbidden)
    assert y.between(0, 100).all()


@needs_raw
def test_split_is_disjoint_reproducible_and_stratified():
    X, y = load_model_data()
    X_tr, X_te, y_tr, y_te = split_data(X, y)
    X_tr2, X_te2, *_ = split_data(X, y)
    assert set(X_tr.index).isdisjoint(X_te.index)
    assert len(X_tr) + len(X_te) == len(X)
    assert list(X_te.index) == list(X_te2.index)
    assert abs((y_tr == 100).mean() - (y_te == 100).mean()) < 0.05


def test_cv_folds_are_stratified_like_the_holdout():
    y = pd.Series([100.0] * 60 + [80.0] * 40)
    X = pd.DataFrame({"a": range(100)})
    cv = CeilingStratifiedKFold(n_splits=5, n_repeats=2, random_state=0)
    folds = list(cv.split(X, y))
    assert len(folds) == cv.get_n_splits() == 10
    for _, test_idx in folds:
        assert (y.iloc[test_idx] == 100).mean() == pytest.approx(0.6)


def test_params_at_grid_edge():
    assert params_at_grid_edge("Ridge", {"model__alpha": 10000}) == {"model__alpha": 10000}
    assert params_at_grid_edge("Ridge", {"model__alpha": 10}) == {}
    # None (unlimited depth) means the upper end is open, so only the low end is an edge
    assert params_at_grid_edge("Random Forest", {"max_depth": 5, "min_samples_leaf": 5}) == {}


# --- Clipping consistency ---------------------------------------------------
def test_clipping_is_consistent_between_cv_scorer_test_metrics_and_predict(toy_metadata, example_df):
    X = pd.DataFrame([EXAMPLE_RECORD] * 4)
    y = pd.Series([100.0, 90.0, 80.0, 70.0])
    model = ConstantModel(150.0)  # predicts an impossible 150%
    expected_rmse = regression_metrics(y, clip_predictions(model.predict(X)))["RMSE"]
    assert -CLIPPED_SCORING["RMSE"](model, X, y) == pytest.approx(expected_rmse)
    assert predict(example_df, model=model, metadata=toy_metadata)[0] == 100.0
    assert predict(example_df, model=ConstantModel(-20.0), metadata=toy_metadata)[0] == 0.0


# --- Strict prediction validation -------------------------------------------
@pytest.mark.parametrize("age", [-1, 121, 500])
def test_impossible_age_rejected(age, example_df, toy_metadata):
    example_df.loc[0, "Age"] = age
    with pytest.raises(InputValidationError, match="Age"):
        validate_input(example_df, toy_metadata)


@pytest.mark.parametrize("age", [0, 120])
def test_age_limits_are_inclusive(age, example_df, toy_metadata):
    example_df.loc[0, "Age"] = age
    validate_input(example_df, toy_metadata)


@pytest.mark.parametrize("col, value", [("AC_1000_Right", -15), ("BC_4000_Right", 125), ("AC_8000_Right", 1000)])
def test_impossible_thresholds_rejected(col, value, example_df, toy_metadata):
    example_df.loc[0, col] = value
    with pytest.raises(InputValidationError, match=col):
        validate_input(example_df, toy_metadata)


def test_missing_required_feature_rejected(example_df, toy_metadata):
    with pytest.raises(KeyError, match="BC_2000_Right"):
        validate_input(example_df.drop(columns="BC_2000_Right"), toy_metadata)


def test_wrong_feature_order_rejected(example_df, toy_metadata):
    with pytest.raises(InputValidationError, match="wrong order"):
        validate_input(example_df[FEATURE_COLUMNS[::-1]], toy_metadata)


def test_extra_columns_rejected_unless_allowed(example_df, toy_metadata):
    df = example_df.assign(Patient_Note="x")
    with pytest.raises(InputValidationError, match="Unexpected columns"):
        validate_input(df, toy_metadata)
    assert list(validate_input(df, toy_metadata, allow_extra_columns=True).columns) == FEATURE_COLUMNS


def test_non_numeric_and_boolean_rejected(toy_metadata):
    text = pd.DataFrame([{**EXAMPLE_RECORD, "Age": "unknown"}])
    with pytest.raises(InputValidationError):
        validate_input(text, toy_metadata)
    boolean = pd.DataFrame([{**EXAMPLE_RECORD, "Age": True}])
    with pytest.raises(InputValidationError):
        validate_input(boolean, toy_metadata)


def test_missing_value_rejected(example_df, toy_metadata):
    example_df["AC_500_Right"] = example_df["AC_500_Right"].astype(float)
    example_df.loc[0, "AC_500_Right"] = np.nan
    with pytest.raises(InputValidationError, match="Missing"):
        validate_input(example_df, toy_metadata)


def test_missing_metadata_fails_clearly(tmp_path, monkeypatch, example_df, toy_model):
    import src.models.predict as pred

    with pytest.raises(FileNotFoundError, match="metadata"):
        load_metadata(tmp_path / "missing.json")
    monkeypatch.setattr(pred, "METADATA_PATH", tmp_path / "missing.json")
    with pytest.raises(FileNotFoundError, match="metadata"):
        pred.predict(example_df, model=toy_model)


def test_outside_training_range_warns_and_flags(example_df, toy_model, toy_metadata):
    with warnings.catch_warnings():
        warnings.simplefilter("error")  # in-range input must not warn
        ok = predict_with_flags(example_df, model=toy_model, metadata=toy_metadata)
    assert not ok["Outside_Training_Range"].iloc[0]

    example_df.loc[0, "AC_8000_Right"] = 110  # valid (<=120) but above training max of 90
    with pytest.warns(OutsideTrainingRangeWarning):
        flagged = predict_with_flags(example_df, model=toy_model, metadata=toy_metadata)
    assert flagged["Outside_Training_Range"].iloc[0]
    assert flagged["Outside_Training_Range_Columns"].iloc[0] == "AC_8000_Right"


def test_inputs_are_not_modified(example_df, toy_model, toy_metadata):
    before = example_df.copy()
    predict_with_flags(example_df, model=toy_model, metadata=toy_metadata)
    pd.testing.assert_frame_equal(example_df, before)


def test_metadata_model_feature_mismatch_rejected(example_df, toy_metadata):
    bad_model = ConstantModel(50.0)
    bad_model.feature_names_in_ = np.array(FEATURE_COLUMNS[::-1])
    with pytest.raises(InputValidationError, match="different features"):
        predict(example_df, model=bad_model, metadata=toy_metadata)


def test_predict_output_shape_and_range(toy_model, toy_metadata):
    rng = np.random.default_rng(0)
    X = pd.DataFrame(rng.integers(0, 60, size=(5, len(FEATURE_COLUMNS))), columns=FEATURE_COLUMNS)
    preds = predict(X, model=toy_model, metadata=toy_metadata)
    assert preds.shape == (5,)
    assert ((preds >= 0) & (preds <= 100)).all()


# --- Model training and reproducibility ----------------------------------------
@needs_raw
def test_models_train_and_beat_baseline_on_training_data():
    X, y = load_model_data()
    X_tr, _, y_tr, _ = split_data(X, y)
    models = make_models()
    baseline = models["Baseline (mean)"].fit(X_tr, y_tr)
    lin = models["Linear Regression"].fit(X_tr, y_tr)
    assert regression_metrics(y_tr, lin.predict(X_tr))["RMSE"] < regression_metrics(y_tr, baseline.predict(X_tr))["RMSE"]


@needs_raw
@needs_artifacts
def test_saved_model_is_reproducible_from_metadata():
    """Rebuild the model from metadata alone (type, hyperparameters, train rows)
    and check it reproduces the saved model's predictions and test metrics."""
    meta = load_metadata()
    X, y = load_model_data()
    train_idx, test_idx = meta["data"]["train_indices"], meta["data"]["test_indices"]

    # Metadata indices must match the deterministic split
    X_tr, X_te, _, _ = split_data(X, y)
    assert sorted(X_tr.index) == train_idx and sorted(X_te.index) == test_idx

    template = make_models()[meta["model_type"]]
    base = template.estimator if hasattr(template, "estimator") else template
    rebuilt = clone(base).set_params(**meta["hyperparameters"]).fit(X.loc[train_idx], y.loc[train_idx])

    saved = joblib.load(MODEL_PATH)
    np.testing.assert_allclose(rebuilt.predict(X.loc[test_idx]), saved.predict(X.loc[test_idx]), atol=1e-8)

    metrics = regression_metrics(y.loc[test_idx], clip_predictions(saved.predict(X.loc[test_idx])))
    for name, value in meta["secondary_holdout_test"]["selected_model"].items():
        assert metrics[name] == pytest.approx(value, abs=1e-3)


@needs_artifacts
def test_metadata_has_required_reproducibility_fields():
    meta = load_metadata()
    for key in ("primary_performance", "secondary_holdout_test", "training_configuration",
                "data", "environment", "limitations", "selected_features"):
        assert key in meta
    assert set(meta["environment"]) >= {"python", "numpy", "pandas", "scikit_learn", "joblib"}
    assert meta["training_configuration"]["random_seed"] == 42
    assert {"RMSE_mean", "RMSE_std", "MAE_mean", "R2_mean"} <= set(meta["primary_performance"])
    assert "test_r2_across_10_splits" not in json.dumps(meta)


# --- Metrics ----------------------------------------------------------------
def test_regression_metrics_known_values():
    m = regression_metrics([100, 80, 60], [90, 80, 70])
    assert m["MAE"] == pytest.approx(20 / 3)
    assert m["MSE"] == pytest.approx(200 / 3)
    assert m["RMSE"] == pytest.approx(np.sqrt(200 / 3))
    assert m["R2"] == pytest.approx(0.75)  # 1 - 200/800


def test_regression_metrics_shape_mismatch():
    with pytest.raises(ValueError):
        regression_metrics([1, 2], [1])
