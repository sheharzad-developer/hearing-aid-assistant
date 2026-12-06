"""Metrics and plots for regression models.

Metric cheat-sheet (target is speech discrimination in percentage points):
* MAE  - average size of the error. "Predictions are off by X points on average."
* MSE  - average of squared errors. Punishes big misses heavily; units are
         points squared, so it is hard to read on its own.
* RMSE - square root of MSE, back in points. Larger than MAE when there are
         some big misses.
* R²   - share of the target's variation the model explains compared with
         always guessing the mean. 1 = perfect, 0 = no better than the mean,
         negative = worse than the mean.
"""

from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # save figures without needing a display

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.metrics import make_scorer, mean_absolute_error, mean_squared_error, r2_score

# Speech discrimination is a percentage, so predictions are limited to 0-100.
# The SAME function is used in cross-validation, hyperparameter tuning,
# test-set evaluation and src/models/predict.py, so all of them agree.
TARGET_MIN, TARGET_MAX = 0.0, 100.0


def clip_predictions(y_pred) -> np.ndarray:
    """Limit predictions to the valid 0-100% range."""
    return np.clip(np.asarray(y_pred, dtype=float), TARGET_MIN, TARGET_MAX)


def _clipped(metric):
    def score(y_true, y_pred):
        return metric(y_true, clip_predictions(y_pred))
    score.__name__ = f"clipped_{metric.__name__}"
    return score


def _rmse(y_true, y_pred):
    return float(np.sqrt(mean_squared_error(y_true, y_pred)))


# Scorers for cross_validate / GridSearchCV. Errors are negated because
# scikit-learn always maximises scores; train.py flips the sign back.
CLIPPED_SCORING = {
    "MAE": make_scorer(_clipped(mean_absolute_error), greater_is_better=False),
    "RMSE": make_scorer(_clipped(_rmse), greater_is_better=False),
    "R2": make_scorer(_clipped(r2_score)),
}


def regression_metrics(y_true, y_pred) -> dict[str, float]:
    """Return MAE, MSE, RMSE and R² as plain floats."""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    if y_true.shape != y_pred.shape:
        raise ValueError(f"Shape mismatch: {y_true.shape} vs {y_pred.shape}")
    mse = mean_squared_error(y_true, y_pred)
    return {
        "MAE": float(mean_absolute_error(y_true, y_pred)),
        "MSE": float(mse),
        "RMSE": float(np.sqrt(mse)),
        "R2": float(r2_score(y_true, y_pred)),
    }


def _save(fig: plt.Figure, path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.tight_layout()
    fig.savefig(path, dpi=120)
    plt.close(fig)
    return path


def plot_actual_vs_predicted(preds: dict[str, np.ndarray], y_true, path: Path) -> Path:
    """One scatter panel per model; dashed line = perfect prediction."""
    n = len(preds)
    fig, axes = plt.subplots(1, n, figsize=(4 * n, 4), sharex=True, sharey=True)
    axes = np.atleast_1d(axes)
    for ax, (name, y_pred) in zip(axes, preds.items()):
        ax.scatter(y_true, y_pred, alpha=0.6, s=20)
        ax.plot([0, 100], [0, 100], "--", color="grey")
        ax.set_title(name, fontsize=10)
        ax.set_xlabel("Actual (%)")
    axes[0].set_ylabel("Predicted (%)")
    fig.suptitle("Actual vs predicted speech discrimination (test set)")
    return _save(fig, path)


def plot_residuals(preds: dict[str, np.ndarray], y_true, path: Path) -> Path:
    """Residual = actual - predicted, against the predicted value."""
    n = len(preds)
    fig, axes = plt.subplots(1, n, figsize=(4 * n, 4), sharey=True)
    axes = np.atleast_1d(axes)
    y_true = np.asarray(y_true)
    for ax, (name, y_pred) in zip(axes, preds.items()):
        ax.scatter(y_pred, y_true - y_pred, alpha=0.6, s=20)
        ax.axhline(0, ls="--", color="grey")
        ax.set_title(name, fontsize=10)
        ax.set_xlabel("Predicted (%)")
    axes[0].set_ylabel("Residual (actual - predicted)")
    fig.suptitle("Residuals (test set)")
    return _save(fig, path)


def plot_model_comparison(table: pd.DataFrame, path: Path) -> Path:
    """Bar charts of CV RMSE (with std) and CV R² per model."""
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.5))
    t = table.sort_values("CV_RMSE_mean")
    axes[0].barh(t.index, t["CV_RMSE_mean"], xerr=t["CV_RMSE_std"], color="#4C72B0")
    axes[0].set_xlabel("Cross-validated RMSE (points, lower is better)")
    axes[0].invert_yaxis()
    axes[1].barh(t.index, t["CV_R2_mean"], xerr=t["CV_R2_std"], color="#55A868")
    axes[1].axvline(0, color="grey", lw=1)
    axes[1].set_xlabel("Cross-validated R² (higher is better)")
    axes[1].invert_yaxis()
    fig.suptitle("Model comparison on the training set (repeated 5-fold CV)")
    return _save(fig, path)


def plot_cv_distribution(cv_scores: dict[str, np.ndarray], path: Path) -> Path:
    """Box plot of per-fold RMSE, showing how stable each model is."""
    df = pd.DataFrame(cv_scores)
    fig, ax = plt.subplots(figsize=(9, 4.5))
    sns.boxplot(data=df, orient="h", ax=ax, color="#8DA0CB")
    ax.set_xlabel("RMSE per CV fold (points)")
    ax.set_title("Cross-validation results: spread across folds")
    return _save(fig, path)


def plot_feature_importance(
    impurity: pd.Series, permutation_mean: pd.Series, permutation_std: pd.Series, path: Path
) -> Path:
    """Side-by-side impurity vs permutation importance for Random Forest."""
    order = permutation_mean.sort_values().index
    fig, axes = plt.subplots(1, 2, figsize=(12, 5), sharey=True)
    axes[0].barh(order, impurity[order], color="#C44E52")
    axes[0].set_title("Impurity-based (MDI), training data")
    axes[0].set_xlabel("Share of total impurity reduction")
    axes[1].barh(order, permutation_mean[order], xerr=permutation_std[order], color="#4C72B0")
    axes[1].axvline(0, color="grey", lw=1)
    axes[1].set_title("Permutation importance, test data")
    axes[1].set_xlabel("Drop in R² when the feature is shuffled")
    fig.suptitle("Random Forest feature importance")
    return _save(fig, path)


def plot_correlation(df: pd.DataFrame, path: Path) -> Path:
    """Correlation heatmap of model inputs and target."""
    fig, ax = plt.subplots(figsize=(10, 8))
    sns.heatmap(df.corr(), annot=True, fmt=".2f", cmap="coolwarm", vmin=-1, vmax=1, ax=ax)
    ax.set_title("Correlation between inputs and target")
    return _save(fig, path)


def plot_learning_curve(sizes, train_scores, val_scores, title: str, path: Path) -> Path:
    """RMSE vs training-set size; a big gap suggests overfitting."""
    fig, ax = plt.subplots(figsize=(7, 4.5))
    for scores, label in ((train_scores, "Training"), (val_scores, "Validation")):
        rmse = -scores
        ax.plot(sizes, rmse.mean(axis=1), "o-", label=label)
        ax.fill_between(
            sizes, rmse.mean(axis=1) - rmse.std(axis=1), rmse.mean(axis=1) + rmse.std(axis=1), alpha=0.2
        )
    ax.set_xlabel("Number of training records")
    ax.set_ylabel("RMSE (points)")
    ax.set_title(title)
    ax.legend()
    return _save(fig, path)
