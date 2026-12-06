"""EXPERIMENTAL: compare regression vs classification for the speech target.

Why: ~60% of right-ear speech discrimination scores are exactly 100%, so a
regression model mostly learns "near-perfect vs reduced". This script tests
whether framing the task as classification is more useful.

Cut-off - read before using the results
---------------------------------------
No validated clinical cut-off was found for THIS test. A boundary of 90% is
widely described in secondary/educational audiology sources as the lower edge
of "excellent / within normal limits" word recognition, and is often attributed
to Goetzinger's (1978) descriptive categories - but the original table could
not be verified for this project. Published norms (e.g. confidence limits for
NU-6 word lists) depend on the degree of hearing loss and on the specific
English word list, and this dataset used an undocumented (likely Turkish)
test. The 90% boundary is therefore used only as a DESCRIPTIVE, EXPERIMENTAL
label ("reduced" = below 90%), never as a clinical classification.
On a 25-word list, "below 90%" means 22 or fewer words correct.

Comparison design (fair to both approaches)
* Same train/test split as the regression model; test set evaluated once.
* Repeated stratified 5-fold CV (3 repeats) on the training set, stratified
  on the experimental label, with the SAME folds for every approach.
* Hyperparameters tuned inside each fold for every approach (nested).
* The regression approach is turned into a classifier by thresholding its
  clipped prediction at 90%; its ranking score is the predicted percentage.

Run:
    python -m src.models.target_investigation
"""

from __future__ import annotations

import json

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.stats import binomtest
from sklearn.base import clone
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, balanced_accuracy_score, recall_score, roc_auc_score, roc_curve
from sklearn.model_selection import GridSearchCV, RepeatedStratifiedKFold, StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from src.config import FIGURES_DIR, METADATA_PATH, RANDOM_STATE, REPORTS_DIR
from src.models.evaluate import clip_predictions
from src.models.train import load_model_data, load_training_frame, make_models, split_data, to_builtin

CUTOFF_PCT = 90.0
LIST_LENGTH = 25  # inferred from 4% score steps; not documented in the dataset

SOURCES = [
    {"note": "Secondary/educational sources describing >=90% as excellent/normal word recognition",
     "urls": ["https://hearinghealthmatters.org/hearingandkids/2020/hearing-loss-speech-perception/",
              "https://hearinglosshelp.com/blog/help-ive-memorized-the-word-list-understanding-hearing-loss-speech-testing/"]},
    {"note": "Expected word-recognition ranges depend on degree of hearing loss (NU-6, English)",
     "urls": ["https://pmc.ncbi.nlm.nih.gov/articles/PMC10583951"]},
    {"note": "Score variability for short word lists modelled as binomial",
     "citation": "Thornton AR, Raffin MJM (1978). Speech-discrimination scores modeled as a binomial "
                 "variable. J Speech Hear Res 21. Updated: Carney E, Schlauch RS (2007), JSLHR 50:1203-1209.",
     "urls": ["https://pubs.asha.org/doi/10.1044/1092-4388(2007/084)"]},
]


def make_classifiers(inner) -> dict:
    """Candidate classifiers; class_weight='balanced' because 'reduced' is the minority class."""
    return {
        "Baseline (prior)": DummyClassifier(strategy="prior"),
        "Logistic Regression": GridSearchCV(
            Pipeline([("scaler", StandardScaler()),
                      ("model", LogisticRegression(class_weight="balanced", max_iter=5000))]),
            {"model__C": [0.01, 0.1, 1, 10, 100]}, cv=inner, scoring="roc_auc", n_jobs=-1,
        ),
        "Random Forest Classifier": GridSearchCV(
            RandomForestClassifier(n_estimators=300, class_weight="balanced", random_state=RANDOM_STATE),
            {"max_depth": [2, 3, 5, None], "min_samples_leaf": [1, 5, 10]},
            cv=inner, scoring="roc_auc", n_jobs=-1,
        ),
    }


def classification_metrics(y_true, score, y_pred) -> dict[str, float]:
    """Positive class = 'reduced'. `score` is higher for more likely reduced."""
    return {
        "ROC_AUC": roc_auc_score(y_true, score),
        "PR_AUC": average_precision_score(y_true, score),
        "Balanced_Accuracy": balanced_accuracy_score(y_true, y_pred),
        "Sensitivity": recall_score(y_true, y_pred, pos_label=1, zero_division=0),
        "Specificity": recall_score(y_true, y_pred, pos_label=0, zero_division=0),
    }


def fit_and_score(name, model, X_tr, y_tr_pct, X_ev, y_ev_label, regression_name):
    """Fit one approach and return (metrics, score) on the evaluation rows."""
    if name.startswith("Regression"):
        model.fit(X_tr, y_tr_pct)
        pred_pct = clip_predictions(model.predict(X_ev))
        score, y_hat = -pred_pct, (pred_pct < CUTOFF_PCT).astype(int)
    else:
        model.fit(X_tr, (y_tr_pct < CUTOFF_PCT).astype(int))
        score = model.predict_proba(X_ev)[:, 1]
        y_hat = (score >= 0.5).astype(int)
    return classification_metrics(y_ev_label, score, y_hat), score


def binomial_uncertainty() -> dict:
    """Exact 95% intervals for scores either side of the cut-off on a 25-word list."""
    out = {}
    for k in (21, 22, 23, 24):
        ci = binomtest(k, LIST_LENGTH).proportion_ci(confidence_level=0.95, method="exact")
        out[f"{k}/{LIST_LENGTH} = {100 * k / LIST_LENGTH:.0f}%"] = [round(100 * ci.low, 1), round(100 * ci.high, 1)]
    return out


def main() -> None:
    df, _ = load_training_frame()
    X, y = load_model_data(df)
    X_train, X_test, y_train, y_test = split_data(X, y)
    label = (y < CUTOFF_PCT).astype(int)
    lab_train, lab_test = label.loc[X_train.index], label.loc[X_test.index]

    regression_name = json.loads(METADATA_PATH.read_text())["model_type"] if METADATA_PATH.exists() else "Random Forest"
    inner = StratifiedKFold(5, shuffle=True, random_state=RANDOM_STATE)
    approaches = make_classifiers(inner)
    # Same tuned regression model type as the main pipeline, re-tuned inside each fold.
    approaches[f"Regression ({regression_name}) thresholded at {CUTOFF_PCT:.0f}%"] = make_models()[regression_name]

    # ---- CV on training set: identical folds for every approach ----
    outer = RepeatedStratifiedKFold(n_splits=5, n_repeats=3, random_state=RANDOM_STATE)
    folds = list(outer.split(X_train, lab_train))
    per_fold = {n: [] for n in approaches}
    oof_first_repeat = {n: pd.Series(np.nan, index=X_train.index) for n in approaches}
    for k, (tr, va) in enumerate(folds):
        for name, model in approaches.items():
            metrics, score = fit_and_score(
                name, clone(model), X_train.iloc[tr], y_train.iloc[tr],
                X_train.iloc[va], lab_train.iloc[va], regression_name,
            )
            per_fold[name].append(metrics)
            if k < 5:
                oof_first_repeat[name].iloc[va] = score
        print(f"  fold {k + 1}/{len(folds)} done")

    cv_table = pd.DataFrame({
        n: {**{f"CV_{m}_mean": np.mean([f[m] for f in fl]) for m in fl[0]},
            **{f"CV_{m}_std": np.std([f[m] for f in fl]) for m in ("ROC_AUC", "Balanced_Accuracy")}}
        for n, fl in per_fold.items()
    }).T.sort_values("CV_ROC_AUC_mean", ascending=False)

    # ---- Holdout test, once ----
    test_rows = {}
    for name, model in approaches.items():
        metrics, _ = fit_and_score(name, clone(model), X_train, y_train, X_test, lab_test, regression_name)
        test_rows[name] = metrics
    test_table = pd.DataFrame(test_rows).T.add_prefix("Test_")

    print("\nCV on training set (primary):")
    print(cv_table.round(3).to_string())
    print("\nHoldout test (secondary, single split):")
    print(test_table.round(3).to_string())

    # ---- Figures ----
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    fig, axes = plt.subplots(1, 2, figsize=(13, 4.5))
    counts = (y * 1).round().value_counts().sort_index()
    axes[0].bar(counts.index, counts.values, width=3, color="#4C72B0")
    axes[0].axvline(CUTOFF_PCT - 2, color="#C44E52", ls="--", label=f"experimental cut-off (<{CUTOFF_PCT:.0f}%)")
    axes[0].set_xlabel("Right-ear speech discrimination (%)")
    axes[0].set_ylabel("Records")
    axes[0].set_title("Target distribution: strong ceiling at 100%")
    axes[0].legend()
    for name, s in oof_first_repeat.items():
        fpr, tpr, _ = roc_curve(lab_train, s)
        axes[1].plot(fpr, tpr, label=f"{name} (AUC {roc_auc_score(lab_train, s):.2f})")
    axes[1].plot([0, 1], [0, 1], ":", color="grey")
    axes[1].set_xlabel("False positive rate")
    axes[1].set_ylabel("True positive rate (reduced detected)")
    axes[1].set_title("Out-of-fold ROC, training set (first CV repeat)")
    axes[1].legend(fontsize=7)
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "target_investigation.png", dpi=120)
    plt.close(fig)

    near = int(y.round().isin([88, 92]).sum())
    report = {
        "status": "EXPERIMENTAL - not a clinical classification",
        "cutoff": {
            "reduced_if_below_pct": CUTOFF_PCT,
            "words_correct_equivalent": f"<= 22 of {LIST_LENGTH} (list length inferred from 4% steps)",
            "justification": "Commonly described lower edge of 'excellent / within normal limits' word "
                             "recognition in secondary sources; original source table not verified; not "
                             "validated for this (undocumented, likely Turkish) test or for hearing-loss degree.",
            "sources": SOURCES,
        },
        "class_balance": {
            "reduced_all": int(label.sum()), "total": len(label),
            "reduced_train": int(lab_train.sum()), "reduced_test": int(lab_test.sum()),
            "test_set_note": "Holdout was stratified on the 100% ceiling, not on this label.",
        },
        "measurement_uncertainty": {
            "exact_95pct_ci_for_25_word_scores": binomial_uncertainty(),
            "records_one_word_from_cutoff (88% or 92%)": near,
            "share_one_word_from_cutoff": near / len(y),
            "note": "Scores either side of the cut-off have overlapping intervals, so labels near the "
                    "boundary are unreliable regardless of the model.",
        },
        "cv_training_set_primary": cv_table.to_dict(orient="index"),
        "holdout_test_secondary": test_table.to_dict(orient="index"),
        "comparison_design": "Same split, same CV folds, nested tuning for every approach.",
    }
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    (REPORTS_DIR / "target_investigation.json").write_text(json.dumps(to_builtin(report), indent=2))
    print(f"\nSaved {REPORTS_DIR / 'target_investigation.json'} and figure.")


if __name__ == "__main__":
    main()
