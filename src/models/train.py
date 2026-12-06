"""Train and compare models that predict right-ear speech discrimination.

Workflow
1. Rebuild the validated dataset from the raw Excel file and compare it with
   the CSV on disk (rewritten if missing or stale). Hash both files.
2. Hold out 20% as a test set, stratified on "scored 100% or not".
3. On the TRAINING set only: compare a baseline and several models with
   repeated stratified 5-fold cross-validation (same stratification as the
   holdout). Hyperparameters are tuned with GridSearchCV *inside* each fold
   (nested CV). All scores use predictions clipped to 0-100%.
4. Pick the model with the lowest mean CV RMSE. **CV metrics are the primary
   performance estimate.**
5. Refit the chosen model on the whole training set and evaluate it ONCE on
   the test set (secondary, single-split result).
6. Diagnostics (feature subsets, young-age sensitivity, learning curve,
   feature importance), then save model, metadata and figures.

Run:
    python -m src.models.train
"""

from __future__ import annotations

import json
import platform
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.base import BaseEstimator, clone
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.model_selection import GridSearchCV, StratifiedKFold, cross_validate, learning_curve, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from src.config import (
    FEATURE_COLUMNS,
    FIGURES_DIR,
    METADATA_PATH,
    MODEL_PATH,
    RANDOM_STATE,
    RAW_DATA_PATH,
    REPORTS_DIR,
    TARGET_COLUMN,
    TARGET_SCALE,
    TEST_SIZE,
    VALIDATED_DATA_PATH,
)
from src.data.clean_data import SOURCE_ROW_COLUMN, YOUNG_AGE_FLAG, ensure_validated_dataset
from src.data.load_data import sha256_file
from src.models import evaluate as ev

SCORING = ev.CLIPPED_SCORING
CV_SPLITS, CV_REPEATS, INNER_SPLITS = 5, 3, 5

PARAM_GRIDS = {
    # Widened after the audit: alpha=100 was at the old upper edge.
    "Ridge": {"model__alpha": [0.1, 1, 10, 100, 1000, 10000]},
    "Random Forest": {"max_depth": [2, 3, 5, None], "min_samples_leaf": [1, 5, 10]},
    # Widened after the audit: 0.03 and 100 were at the old lower edges.
    "Gradient Boosting": {
        "learning_rate": [0.01, 0.03, 0.1],
        "n_estimators": [50, 100, 300],
        "max_depth": [2, 3],
    },
}

LIMITATIONS = [
    "Educational prototype only - not a medical device, diagnostic tool or hearing-aid fitting tool.",
    "Primary performance = repeated stratified 5-fold CV on the training set. The single holdout test "
    "split happened to be favourable (test R2 well above CV R2) and is NOT the expected general performance.",
    "CV folds share training data and the 3 repeats re-use the same records, so fold-to-fold spread "
    "describes variability, not independent replications.",
    "Small dataset (323 records after removing 1 exact duplicate) from one hospital (Meltem Hospital, Istanbul).",
    "No participant IDs: the dataset description says 324 individuals, but uniqueness cannot be verified.",
    "Right/left sheets appear paired by row (data-derived evidence, not proof). Only right-ear inputs are "
    "used, so the model does not depend on pairing.",
    "Ceiling effect: ~60% of records score 100%, which only means 'at or above the test's limit'. "
    "The model is least reliable for low scores, which are rare (8 records below 50%).",
    "Speech discrimination test details (word list, presentation level, language) are not documented; "
    "scores appear to come from 25-word lists (4% steps), which carry wide binomial uncertainty.",
    "Two records (ages 1 and 4) have scores that standard word-list tests could not produce at that age; "
    "they are kept and flagged (see sensitivity check).",
    "Predictions are clipped to 0-100%. Inputs outside the training range are extrapolations and are flagged.",
]


# --------------------------------------------------------------------------
# Cross-validation splitter
# --------------------------------------------------------------------------
class CeilingStratifiedKFold:
    """Repeated K-fold that keeps the share of 100% scores similar in every fold.

    This mirrors the holdout split's stratification. Scikit-learn's own
    StratifiedKFold needs class labels, so we stratify on (y >= 100) internally.
    Works for both the outer CV loop and the GridSearchCV inner loop.
    """

    def __init__(self, n_splits: int = 5, n_repeats: int = 1, random_state: int | None = None):
        self.n_splits = n_splits
        self.n_repeats = n_repeats
        self.random_state = random_state

    def split(self, X, y, groups=None):
        if y is None:
            raise ValueError("CeilingStratifiedKFold needs y to stratify.")
        strata = (np.asarray(y) >= TARGET_SCALE).astype(int)
        for r in range(self.n_repeats):
            seed = None if self.random_state is None else self.random_state + r
            yield from StratifiedKFold(self.n_splits, shuffle=True, random_state=seed).split(X, strata)

    def get_n_splits(self, X=None, y=None, groups=None) -> int:
        return self.n_splits * self.n_repeats


# --------------------------------------------------------------------------
# Data
# --------------------------------------------------------------------------
def load_training_frame() -> tuple[pd.DataFrame, str]:
    """Validated dataset, rebuilt from the raw Excel file if the CSV is missing or stale."""
    return ensure_validated_dataset(RAW_DATA_PATH, VALIDATED_DATA_PATH)


def load_model_data(df: pd.DataFrame | None = None) -> tuple[pd.DataFrame, pd.Series]:
    """Return X (input features, model order) and y (target in percent)."""
    if df is None:
        if VALIDATED_DATA_PATH.exists():
            df = pd.read_csv(VALIDATED_DATA_PATH)
        else:
            df, _ = load_training_frame()

    missing = [c for c in FEATURE_COLUMNS + [TARGET_COLUMN] if c not in df.columns]
    if missing:
        raise KeyError(f"Dataset is missing required columns: {missing}")
    if df[FEATURE_COLUMNS + [TARGET_COLUMN]].isna().any().any():
        raise ValueError("Missing values found in model columns; investigate before training.")

    X = df[FEATURE_COLUMNS].astype(float)
    y = (df[TARGET_COLUMN] * TARGET_SCALE).rename("Speech_Discrimination_Right_Pct")
    return X, y


def split_data(X: pd.DataFrame, y: pd.Series, test_size: float = TEST_SIZE, seed: int = RANDOM_STATE):
    """Train/test split, stratified so both sets have a similar share of 100% scores.

    Each row holds one record's right-ear inputs and right-ear target, so a
    row split never puts the same ear in both sets. Possible repeat visits by
    the same person cannot be detected (no IDs).

    Rows are returned sorted by index. Tree ensembles can break ties between
    equally good splits differently depending on row order, so a canonical
    order lets the model be rebuilt exactly from the indices in the metadata.
    """
    strata = (y >= TARGET_SCALE).astype(int)
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=test_size, random_state=seed, stratify=strata)
    return X_tr.sort_index(), X_te.sort_index(), y_tr.sort_index(), y_te.sort_index()


# --------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------
def inner_cv() -> CeilingStratifiedKFold:
    return CeilingStratifiedKFold(INNER_SPLITS, 1, RANDOM_STATE)


def outer_cv() -> CeilingStratifiedKFold:
    return CeilingStratifiedKFold(CV_SPLITS, CV_REPEATS, RANDOM_STATE)


def make_models() -> dict[str, BaseEstimator]:
    """All candidate models. Scaling lives inside each Pipeline, so it is
    fitted on training folds only (no preprocessing leakage)."""

    def scaled(model):
        return Pipeline([("scaler", StandardScaler()), ("model", model)])

    def tuned(estimator, name):
        return GridSearchCV(estimator, PARAM_GRIDS[name], cv=inner_cv(), scoring=SCORING["RMSE"], n_jobs=-1)

    return {
        # Always predicts the training mean - any useful model must beat it.
        "Baseline (mean)": DummyRegressor(strategy="mean"),
        # Scaling doesn't change OLS predictions but makes coefficients comparable.
        "Linear Regression": scaled(LinearRegression()),
        # Thresholds are strongly correlated; Ridge shrinks coefficients to cope.
        "Ridge": tuned(scaled(Ridge()), "Ridge"),
        # Tree models don't need scaling.
        "Random Forest": tuned(RandomForestRegressor(n_estimators=300, random_state=RANDOM_STATE), "Random Forest"),
        "Gradient Boosting": tuned(GradientBoostingRegressor(random_state=RANDOM_STATE), "Gradient Boosting"),
    }


def summarise_cv(res: dict) -> dict[str, float]:
    """Turn cross_validate output into positive-valued mean/std metrics."""
    row = {}
    for m in SCORING:
        sign = 1 if m == "R2" else -1
        row[f"CV_{m}_mean"] = sign * res[f"test_{m}"].mean()
        row[f"CV_{m}_std"] = res[f"test_{m}"].std()
        if f"train_{m}" in res:
            row[f"Train_{m}_mean"] = sign * res[f"train_{m}"].mean()
    return row


def cross_validate_models(models: dict, X_train, y_train) -> tuple[pd.DataFrame, dict]:
    """Repeated stratified 5-fold CV (3 repeats) on the training set for every model."""
    rows, fold_rmse = {}, {}
    for name, model in models.items():
        print(f"  cross-validating {name} ...")
        res = cross_validate(model, X_train, y_train, cv=outer_cv(), scoring=SCORING, return_train_score=True)
        rows[name] = summarise_cv(res)
        fold_rmse[name] = -res["test_RMSE"]
    return pd.DataFrame(rows).T, fold_rmse


def underlying_estimator(model: BaseEstimator) -> BaseEstimator:
    """Unwrap a fitted GridSearchCV / Pipeline to the final estimator."""
    if isinstance(model, GridSearchCV):
        model = model.best_estimator_
    if isinstance(model, Pipeline):
        model = model.steps[-1][1]
    return model


def final_pipeline(model: BaseEstimator) -> BaseEstimator:
    """Unwrap a fitted GridSearchCV to the refit best pipeline/estimator."""
    return model.best_estimator_ if isinstance(model, GridSearchCV) else model


def params_at_grid_edge(name: str, best: dict) -> dict:
    """Which selected hyperparameters sit at the edge of their search range."""
    edges = {}
    for param, values in PARAM_GRIDS.get(name, {}).items():
        numeric = [v for v in values if v is not None]
        value = best[param]
        if value is None or not numeric:
            continue
        if value == min(numeric) or (value == max(numeric) and None not in values):
            edges[param] = value
    return edges


# --------------------------------------------------------------------------
# Diagnostics
# --------------------------------------------------------------------------
FEATURE_SETS = {
    "All right-ear thresholds + Age (11)": FEATURE_COLUMNS,
    "AC thresholds + Age (7)": ["Age"] + [c for c in FEATURE_COLUMNS if c.startswith("AC_")],
    "BC thresholds + Age (5)": ["Age"] + [c for c in FEATURE_COLUMNS if c.startswith("BC_")],
    "Without Age (10)": [c for c in FEATURE_COLUMNS if c != "Age"],
}


def compare_feature_sets(estimator: BaseEstimator, X_train, y_train) -> pd.DataFrame:
    """CV metrics of one (already tuned) estimator on different feature subsets."""
    out = {}
    for name, cols in FEATURE_SETS.items():
        res = cross_validate(clone(estimator), X_train[cols], y_train, cv=outer_cv(), scoring=SCORING)
        out[name] = summarise_cv(res)
    return pd.DataFrame(out).T[["CV_MAE_mean", "CV_RMSE_mean", "CV_RMSE_std", "CV_R2_mean"]]


def young_age_sensitivity(estimator: BaseEstimator, X_train, y_train) -> dict:
    """CV of the selected model with and without the flagged very young records."""
    keep = X_train["Age"] >= YOUNG_AGE_FLAG
    out = {"records_removed_from_training_set": int((~keep).sum())}
    for label, (Xs, ys) in {"with": (X_train, y_train), "without": (X_train[keep], y_train[keep])}.items():
        out[f"{label}_young_records"] = summarise_cv(
            cross_validate(clone(estimator), Xs, ys, cv=outer_cv(), scoring=SCORING)
        )
    return out


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
def to_builtin(obj):
    """Make numpy/pandas values JSON serialisable."""
    if isinstance(obj, dict):
        return {str(k): to_builtin(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [to_builtin(v) for v in obj]
    if isinstance(obj, (bool, np.bool_)):
        return bool(obj)
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        return round(float(obj), 4)
    return obj


def package_versions() -> dict[str, str]:
    return {
        "python": platform.python_version(),
        "numpy": np.__version__,
        "pandas": pd.__version__,
        "scikit_learn": sklearn.__version__,
        "joblib": joblib.__version__,
    }


def main() -> None:
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)

    df, data_status = load_training_frame()
    print(f"Validated dataset: {data_status}")
    X, y = load_model_data(df)
    X_train, X_test, y_train, y_test = split_data(X, y)
    print(f"Data: {len(X)} records | train {len(X_train)} | test {len(X_test)}")

    ev.plot_correlation(pd.concat([X, y], axis=1), FIGURES_DIR / "feature_correlation.png")

    # 1. PRIMARY: compare models with nested, stratified CV on the training set.
    models = make_models()
    cv_table, fold_rmse = cross_validate_models(models, X_train, y_train)
    cv_table = cv_table.sort_values("CV_RMSE_mean")
    print("\nCross-validation, training set only (PRIMARY):")
    print(cv_table[["CV_MAE_mean", "CV_RMSE_mean", "CV_RMSE_std", "CV_R2_mean", "Train_RMSE_mean"]].round(2))

    # 2. Fit every model on the full training set (tuning happens inside).
    fitted = {name: clone(m).fit(X_train, y_train) for name, m in models.items()}
    best_params = {n: m.best_params_ for n, m in fitted.items() if isinstance(m, GridSearchCV)}
    edges = {n: params_at_grid_edge(n, p) for n, p in best_params.items()}

    # 3. Select by CV only - the test set plays no part in the choice.
    candidates = cv_table.drop(index="Baseline (mean)")
    best_name = candidates["CV_RMSE_mean"].idxmin()
    runner_up = candidates["CV_RMSE_mean"].drop(index=best_name).idxmin()
    best_model = final_pipeline(fitted[best_name])
    margin = candidates.loc[runner_up, "CV_RMSE_mean"] - candidates.loc[best_name, "CV_RMSE_mean"]
    print(f"\nSelected by CV RMSE: {best_name} {best_params.get(best_name, {})} "
          f"(runner-up {runner_up}, {margin:.2f} points behind; fold std "
          f"{candidates.loc[best_name, 'CV_RMSE_std']:.2f})")

    # 4. SECONDARY: single holdout test evaluation, clipped like CV.
    test_preds = {name: ev.clip_predictions(m.predict(X_test)) for name, m in fitted.items()}
    test_table = pd.DataFrame({n: ev.regression_metrics(y_test, p) for n, p in test_preds.items()}).T
    print("\nHoldout test set, single split (SECONDARY):")
    print(test_table.round(2))

    # 5. Figures
    ev.plot_actual_vs_predicted(test_preds, y_test, FIGURES_DIR / "actual_vs_predicted.png")
    ev.plot_residuals(test_preds, y_test, FIGURES_DIR / "residuals.png")
    ev.plot_model_comparison(cv_table, FIGURES_DIR / "model_comparison.png")
    ev.plot_cv_distribution(fold_rmse, FIGURES_DIR / "cv_results.png")

    rf = final_pipeline(fitted["Random Forest"])
    perm = permutation_importance(rf, X_test, y_test, n_repeats=30, random_state=RANDOM_STATE, scoring="r2")
    impurity = pd.Series(rf.feature_importances_, index=FEATURE_COLUMNS)
    perm_mean = pd.Series(perm.importances_mean, index=FEATURE_COLUMNS)
    perm_std = pd.Series(perm.importances_std, index=FEATURE_COLUMNS)
    ev.plot_feature_importance(impurity, perm_mean, perm_std, FIGURES_DIR / "feature_importance_rf.png")
    coefficients = pd.Series(underlying_estimator(fitted["Linear Regression"]).coef_, index=FEATURE_COLUMNS)

    sizes, tr_scores, val_scores = learning_curve(
        clone(best_model), X_train, y_train, cv=inner_cv(),
        scoring=SCORING["RMSE"], train_sizes=np.linspace(0.2, 1.0, 6),
    )
    ev.plot_learning_curve(sizes, tr_scores, val_scores, f"Learning curve - {best_name}",
                           FIGURES_DIR / "learning_curve.png")

    # 6. Diagnostics with the selected model's hyperparameters fixed.
    feature_sets = compare_feature_sets(best_model, X_train, y_train)
    print("\nFeature-set comparison (CV, selected model):")
    print(feature_sets.round(2))
    sensitivity = young_age_sensitivity(best_model, X_train, y_train)
    print(f"Young-age sensitivity: CV RMSE with {sensitivity['with_young_records']['CV_RMSE_mean']:.2f} "
          f"vs without {sensitivity['without_young_records']['CV_RMSE_mean']:.2f}")

    # 7. Save model and metadata.
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(best_model, MODEL_PATH)

    best_cv = cv_table.loc[best_name]
    source_rows = df[SOURCE_ROW_COLUMN]
    metadata = {
        "model_type": best_name,
        "estimator": type(underlying_estimator(best_model)).__name__,
        "hyperparameters": best_params.get(best_name, {}),
        "target_variable": TARGET_COLUMN,
        "target_unit": "percent (raw proportion x 100); predictions clipped to 0-100",
        "selected_features": FEATURE_COLUMNS,
        "feature_order_note": "Inputs must be supplied with exactly these names in exactly this order.",
        "primary_performance": {
            "description": "Repeated stratified 5-fold CV (3 repeats = 15 folds) on the training set, "
                           "hyperparameters tuned inside each fold (nested CV), predictions clipped to 0-100. "
                           "This is the expected-performance estimate.",
            "MAE_mean": best_cv["CV_MAE_mean"], "MAE_std": best_cv["CV_MAE_std"],
            "RMSE_mean": best_cv["CV_RMSE_mean"], "RMSE_std": best_cv["CV_RMSE_std"],
            "R2_mean": best_cv["CV_R2_mean"], "R2_std": best_cv["CV_R2_std"],
            "train_RMSE_mean": best_cv["Train_RMSE_mean"],
            "n_folds": CV_SPLITS * CV_REPEATS,
            "note": "Folds overlap in training data and repeats re-use the same records; the std "
                    "describes variability, not independent replications.",
        },
        "cv_all_models": cv_table[["CV_MAE_mean", "CV_RMSE_mean", "CV_RMSE_std", "CV_R2_mean"]].to_dict(orient="index"),
        "model_selection": {
            "rule": "Lowest mean CV RMSE among non-baseline models. Test set not used.",
            "runner_up": runner_up,
            "margin_rmse_points": margin,
            "note": "Margins smaller than the fold std mean the ranking is not firm.",
        },
        "secondary_holdout_test": {
            "description": "Single 80/20 split evaluated once after model selection. This split was "
                           "favourable relative to CV; it is NOT the expected general performance.",
            "selected_model": test_table.loc[best_name].to_dict(),
            "baseline": test_table.loc["Baseline (mean)"].to_dict(),
        },
        "training_configuration": {
            "test_size": TEST_SIZE,
            "holdout_stratification": "score == 100% vs < 100%",
            "cv": f"CeilingStratifiedKFold(n_splits={CV_SPLITS}, n_repeats={CV_REPEATS}) outer; "
                  f"{INNER_SPLITS}-fold same stratification inner (GridSearchCV)",
            "scoring": "RMSE on clipped predictions (MAE, R2 also reported)",
            "param_grids": PARAM_GRIDS,
            "selected_params_at_grid_edge": edges,
            "random_seed": RANDOM_STATE,
        },
        "training_date_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "data": {
            "source": "Mendeley Data, DOI 10.17632/662j59nd4r.1 (CC BY 4.0)",
            "raw_file": RAW_DATA_PATH.name,
            "raw_file_sha256": sha256_file(RAW_DATA_PATH),
            "processed_file": VALIDATED_DATA_PATH.name,
            "processed_file_sha256": sha256_file(VALIDATED_DATA_PATH),
            "processed_file_status_at_training": data_status,
            "raw_dimensions": {"right_sheet": [324, 16], "left_sheet": [324, 16]},
            "processed_dimensions": list(df.shape),
            "records_used": len(X),
            "train_records": len(X_train),
            "test_records": len(X_test),
            "index_note": "Indices are 0-based row positions in the processed CSV; excel_rows are the "
                          "matching rows in the raw spreadsheet (header = row 1).",
            "train_indices": sorted(X_train.index.tolist()),
            "test_indices": sorted(X_test.index.tolist()),
            "train_excel_rows": sorted(source_rows.loc[X_train.index].tolist()),
            "test_excel_rows": sorted(source_rows.loc[X_test.index].tolist()),
        },
        "diagnostics": {
            "note": "Diagnostics reuse the selected hyperparameters (no re-tuning per fold), so they are "
                    "slightly optimistic versus primary_performance. Compare them only with each other.",
            "feature_set_comparison_cv": feature_sets.to_dict(orient="index"),
            "young_age_sensitivity_cv": sensitivity,
        },
        "feature_input_ranges_in_training_data": {
            c: [float(X[c].min()), float(X[c].max())] for c in FEATURE_COLUMNS
        },
        "limitations": LIMITATIONS,
        "environment": package_versions(),
    }
    METADATA_PATH.write_text(json.dumps(to_builtin(metadata), indent=2))

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    comparison = cv_table.join(test_table.add_prefix("Test_"))
    comparison.round(4).to_csv(REPORTS_DIR / "model_comparison.csv")
    feature_sets.round(4).to_csv(REPORTS_DIR / "feature_set_comparison.csv")
    pd.DataFrame({
        "RF_impurity": impurity, "RF_permutation_mean": perm_mean,
        "RF_permutation_std": perm_std, "LinReg_coef_scaled": coefficients,
    }).round(4).to_csv(REPORTS_DIR / "feature_importance.csv")
    (REPORTS_DIR / "best_hyperparameters.json").write_text(
        json.dumps(to_builtin({"best_params": best_params, "at_grid_edge": edges}), indent=2)
    )
    stale = REPORTS_DIR / "split_stability.csv"  # removed experiment (see README)
    if stale.exists():
        stale.unlink()

    print(f"\nSaved model    -> {MODEL_PATH}")
    print(f"Saved metadata -> {METADATA_PATH}")
    print(f"Saved figures  -> {FIGURES_DIR}")


if __name__ == "__main__":
    main()
