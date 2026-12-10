# Hearing Assistant — Educational ML Prototype

[![CI](https://github.com/sheharzad-developer/hearing-aid-assistant/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sheharzad-developer/hearing-aid-assistant/actions/workflows/ci.yml)

> **This is an educational research prototype. It is NOT a medical diagnostic system, a hearing-screening tool, or a hearing-aid prescription/fitting tool.** Its outputs must not be used to make decisions about anyone's hearing or care.

## Screenshots

Captured from the running app with real dataset records (Excel row 69 on the audiogram pages).

| Overview | Audiogram |
|---|---|
| ![Overview page: dataset counts, model performance and a featured audiogram](docs/screenshots/overview.png) | ![Audiogram page: measured thresholds for both ears, legend and per-ear tables](docs/screenshots/audiogram.png) |
| **How to read this audiogram** (collapsible guide) | **Speech Analysis** (model estimate) |
| ![The expanded reading guide explaining axes, symbols, PTA and missing values](docs/screenshots/audiogram-guide.png) | ![Speech Analysis page with an example input and the labelled model estimate](docs/screenshots/speech-analysis.png) |
| **Dataset Explorer** | **Model Insights** |
| ![Dataset Explorer table of measured records with age filters](docs/screenshots/dataset-explorer.png) | ![Model Insights page comparing models by cross-validated RMSE](docs/screenshots/model-insights.png) |
| **Mobile (390 px)** | **PDF report** (page 1) |
| <img src="docs/screenshots/audiogram-mobile.png" alt="Audiogram page on a 390 px wide phone screen, with the Download PDF Report button" width="300"> | <img src="docs/screenshots/pdf-report.png" alt="First page of the downloaded PDF report: header, disclaimer and the audiogram chart" width="420"> |

## 1. Project overview

The project explores a public audiology dataset and builds a small, transparent machine-learning pipeline with Python and scikit-learn. The ML experiment asks:

> *How well can right-ear **speech discrimination** be estimated from age and right-ear pure-tone thresholds?*

The goal is to learn and demonstrate good practice (validation, leakage checks, honest evaluation), not to produce a clinical model.

The repository also contains a **web application** (FastAPI backend + React frontend) for exploring the dataset, viewing audiograms and trying the saved model. See [section 12](#12-web-application).

## 2. Dataset source

- **Mendeley Data**, "Audio Data" by Tolga Barisik and Ahmet Hamdi Kepekci (V1, 27 August 2024), DOI [10.17632/662j59nd4r.1](https://doi.org/10.17632/662j59nd4r.1), licence CC BY 4.0
- The description says it covers "324 individuals' auditory parameters", collected at Meltem Hospital (Istanbul), assessed separately for each ear. It gives no test methodology.
- File: `data/raw/audio_dataset.xlsx` (column names in Turkish). It's never modified.

### Licensing and redistribution

- **Code:** MIT. See [`LICENSE`](LICENSE).
- **Data:** CC BY 4.0, licensed separately from the code. See [`DATA_LICENSE.md`](DATA_LICENSE.md).
  - The raw dataset is redistributed unchanged.
  - The processed CSVs are modified (translated, combined, de-duplicated, with added features).
  - The trained model, reports and notebook outputs are derived from the data.
  - All of these keep the attribution: Tolga Barisik and Ahmet Hamdi Kepekci, "Audio Data", Mendeley Data, V1
    (2024), DOI 10.17632/662j59nd4r.1.
- **Images:** the app uses only original SVG illustrations and the generated report figures. It includes no
  third-party photographs.

## 3. Dataset structure

| Sheet | Meaning | Shape |
|---|---|---|
| `Sağ_kulak` | Right ear | 324 rows × 16 columns |
| `Sol_kulak` | Left ear | 324 rows × 16 columns |

Each sheet has: age, AC thresholds at 250/500/1000/2000/4000/8000 Hz, BC thresholds at 500/1000/2000/4000 Hz, AC and BC pure-tone averages, speech reception threshold, most comfortable level, and speech discrimination.

### Column translation

| Turkish | English (suffix `_Right` / `_Left`) |
|---|---|
| `Yas` | `Age` (shared, no suffix) |
| `HavaNNNN` | `AC_NNNN` — air-conduction threshold at NNNN Hz (dB HL) |
| `KemikNNNN` | `BC_NNNN` — bone-conduction threshold at NNNN Hz (dB HL) |
| `SafsesOrtalamaHava` / `Kemik` | `AC_PTA` / `BC_PTA` — pure-tone average |
| `KonusmayiAlmaEsigi` | `Speech_Reception_Threshold` (dB HL) |
| `EnRahatSesYuksekligi` | `Most_Comfortable_Level` (dB HL) |
| `KonusmayiAyirtetme` | `Speech_Discrimination` (proportion 0–1) |

The validated CSV also has `Source_Excel_Row`, so each record can be traced back to its spreadsheet row. It is never a model input.

### Dataset validation (`python -m src.data.clean_data`)

Full results are in `reports/data_validation_report.json`. **Row numbers are Excel row numbers**: the header is row 1 and the first record is row 2, the same in both sheets.

| Check | Result |
|---|---|
| Missing values | 0 |
| Thresholds outside −10…120 dB HL, or not multiples of 5 | 0 |
| Speech discrimination outside 0–1 | 0 |
| **Participant IDs** | **None in the dataset** |
| **Ear pairing** (calculated each run, see below) | **Supported**, not proven |
| Exact duplicates | **Excel row 229 is an exact copy of row 228** (all 31 values, in both sheets). Removed as a likely double entry and logged in `data/processed/excluded_records.csv`. **This is the only exclusion** (324 → 323) |
| Very young participants | Excel rows 2 (age 1, score 100%) and 3 (age 4, 96%). Standard word-list tests couldn't produce these scores at age 1. **Kept and flagged**; the training run reports a sensitivity check without them |
| Flagged, not removed | BC more than 10 dB worse than AC (Excel rows 190, 290, 306, right ear); SRT and PTA differ by more than 10 dB (rows 114, 289); scores off the 4% grid (row 275: 0.66; row 306 left: 0.50); stored BC-PTA ≠ mean of BC 500/1k/2k (6 right, 7 left rows); 78 thresholds at the −10 dB floor; IQR outliers |

**Ear pairing.** The conclusion is calculated from the data each run, not written in by hand:
- **Ages:** match on every row.
- **Correlation:** same-row right/left PTA correlation (AC 0.54, BC 0.72) is higher than in all 200 shuffles within the same age (permutation p = 0.005, the smallest possible with 200 shuffles).
- **After removing age:** the correlation remains (partial r 0.45 for AC, 0.55 for BC).
- **Sort order:** the right sheet is sorted by Age then right-ear AC PTA in 100% of age groups, while the left sheet follows the right sheet's order (sorted by its own PTA in only 11%). That suggests both sheets were split from one sorted table.

This is strong statistical evidence, but without IDs it isn't proof. The model uses only right-ear data, so it doesn't depend on pairing.

**Unique people.** The source says 324 individuals, but uniqueness can't be checked. One person could appear more than once without being an exact duplicate.

**Duplicate removal is a judgment call.** If rows 228 and 229 really were two different people, removing one loses a record.

**Staleness.** Each training run rebuilds the validated dataset from the raw Excel file and compares it with the CSV on disk. If the CSV is missing or different, it's rewritten. SHA-256 hashes of both files go into the model metadata.

Outputs:
- `data/processed/hearing_dataset_both_ears.csv`: validated, combined, de-duplicated (323 × 32)
- `data/processed/hearing_dataset_features.csv`: the same plus engineered features (`python -m src.features.build_features`)
- `data/processed/excluded_records.csv`: the removed record and why
- `data/processed/hearing_dataset_clean.csv`: legacy right-ear-only file from notebook 01, kept for reference only

## 4. Audiology concepts

- **Air conduction (AC):** the threshold measured through headphones. It reflects the whole hearing pathway. A higher dB HL value means worse hearing.
- **Bone conduction (BC):** the threshold measured with a vibrator on the skull. It mostly reflects **inner ear / nerve** (sensorineural) function.
- **Pure tone average (PTA):** the average threshold at key speech frequencies. **Here PTA = mean of 500, 1000 and 2000 Hz.** This was verified for 100% of AC rows and about 98% of BC rows, so PTA is derived from other columns.
- **Air-bone gap (ABG):** AC − BC at the same frequency. A large gap (often more than about 10 dB) suggests a **conductive** component.
- **Speech discrimination (word recognition):** the share of words repeated correctly when speech is loud enough to hear. It's stored as a proportion, mostly in 0.04 steps, consistent with 25-word lists. About 60% of records score 100%.

## 5. Feature engineering (`src/features/build_features.py`)

| Feature | Formula | Notes |
|---|---|---|
| `ABG_<f>_<Ear>` | `AC_<f> − BC_<f>` | f = 500, 1000, 2000, 4000 Hz only (no BC at 250/8000 Hz, so no values are invented) |
| `Average_ABG_<Ear>` | Mean of the four ABGs | dB |
| `PTA_Ear_Difference` | `AC_PTA_Right − AC_PTA_Left` | Positive = right ear worse. Assumes pairing |

All original measurements are kept. The engineered features are used for exploration, **not** as model inputs, because they're linear combinations of the inputs.

## 6. Machine-learning setup

**Target:** `Speech_Discrimination_Right` × 100 (percent). Predictions are clipped to 0–100%. The same clip function is used in CV scoring, tuning, test evaluation and prediction.

**Inputs (11, in this exact order):** `Age, AC_250_Right, AC_500_Right, AC_1000_Right, AC_2000_Right, AC_4000_Right, AC_8000_Right, BC_500_Right, BC_1000_Right, BC_2000_Right, BC_4000_Right`.

**Leakage checks — excluded columns and why:**

| Excluded | Reason |
|---|---|
| `Speech_Discrimination_Right` | The target |
| `Speech_Discrimination_Left` | The other ear's score (r = 0.81 with the target); a proxy for it |
| `AC_PTA_Right`, `BC_PTA_Right` | Verified averages of input thresholds, so redundant |
| `Speech_Reception_Threshold_Right`, `Most_Comfortable_Level_Right` | Speech-audiometry results from the same session; excluded to keep inputs to demographic and pure-tone data |
| All left-ear columns | Pairing is not proven |
| Engineered ABG features, `Source_Excel_Row` | Redundant, or not a measurement |

**Split and validation:**
- **Holdout split:** 80/20, `random_state=42`, stratified on "scored 100% or not". Rows come back sorted so the model can be rebuilt exactly from the indices in the metadata.
- **Model comparison:** **repeated stratified 5-fold CV (3 repeats = 15 folds) on the training set only**, using the *same* "100% or not" stratification. Hyperparameters are tuned with `GridSearchCV` inside each fold (nested CV).
- **Scaling:** `StandardScaler` sits inside scikit-learn `Pipeline`s, so it's fitted on training folds only.
- **Test set:** used **once**, after the model was chosen. It played no part in tuning or selection.

**Algorithms and search ranges** (widened after the audit):

| Model | Idea | Search range |
|---|---|---|
| Baseline (mean) | Always predicts the training mean | — |
| Linear Regression | Straight-line combination of inputs | — |
| Ridge | Shrinks coefficients; copes with correlated thresholds | `alpha` 0.1 … 10 000 |
| Random Forest | Average of many decision trees | `max_depth` 2/3/5/None, `min_samples_leaf` 1/5/10 |
| Gradient Boosting | Trees added one at a time to fix earlier errors | `learning_rate` 0.01/0.03/0.1, `n_estimators` 50/100/300, `max_depth` 2/3 |

## 7. Model evaluation

### Metrics in plain language
- **MAE:** on average, how many percentage points the prediction is off.
- **MSE:** the average of squared errors. Big misses count much more; units are "points²".
- **RMSE:** √MSE, back in points. Much bigger than MAE means some large misses.
- **R²:** variation explained compared with always guessing the average. 1 = perfect, 0 = no better than the average, below 0 = worse.

### Primary results: cross-validation on the training set

**This is the expected-performance estimate.**

| Model | CV MAE | CV RMSE ± std | CV R² ± std | Train RMSE |
|---|---|---|---|---|
| **Gradient Boosting** (selected) | 5.46 | **9.34 ± 2.16** | 0.45 ± 0.20 | 4.77 |
| Random Forest | 5.44 | 9.46 ± 1.85 | 0.46 ± 0.10 | 6.55 |
| Ridge | 5.58 | 9.72 ± 2.24 | 0.44 ± 0.07 | 9.53 |
| Linear Regression | 5.69 | 9.86 ± 2.24 | 0.42 ± 0.08 | 9.36 |
| Baseline (mean) | 8.45 | 13.08 ± 2.82 | −0.02 ± 0.04 | 13.34 |

- **Selection:** Gradient Boosting (`learning_rate=0.1, n_estimators=50, max_depth=2`) won by the rule set in advance, lowest CV RMSE. **But it beat Random Forest by only 0.12 points, far less than the fold std (about 2)**, so the two are effectively tied. Random Forest has slightly better MAE and R² and less fold-to-fold variation.
- **Hyperparameters are unstable:** re-ordering the training rows alone moved Gradient Boosting from (0.01, 300 trees) to (0.1, 50 trees). Those settings are roughly equivalent (learning rate × trees), so the search surface is flat. Don't read meaning into the exact values. Both selected values sit at the edge of their ranges; the metadata records this.
- **Clipping matters for linear models:** linear models often predict above 100%. With clipping applied consistently, their CV MAE dropped from 6.55 to 5.69.
- **Fold spread is the stability measure.** Folds overlap in training data and the repeats reuse the same records, so this describes variability, not independent replications.

### Secondary result: single holdout test split

| Model | Test MAE | Test RMSE | Test R² |
|---|---|---|---|
| Gradient Boosting (selected) | 6.47 | 10.40 | 0.65 |
| Random Forest | 6.36 | 10.59 | 0.64 |
| Linear Regression | 6.86 | 11.49 | 0.58 |
| Baseline (mean) | 11.32 | 17.87 | −0.03 |

**The test R² values (0.65 now, 0.67 for the earlier Random Forest version) come from one favourable 80/20 split. They are not the expected general performance.** Use the CV R² of about 0.45, which also varies a lot by fold (std 0.20).

**Removed:** an earlier "10 random splits" experiment reused one set of hyperparameters, tuned on data that made up 75–85% of each of those test sets. It was optimistic, and overlapping splits aren't independent validation.

### Other findings
- **Overfitting/underfitting:** Gradient Boosting has a large train/CV gap (4.8 vs 9.3), a sign of overfitting. The linear models have a small gap but higher error, a sign of underfitting.
- **Feature importance** (`feature_importance_rf.png`, Random Forest): permutation importance on the test set ranks BC 4000 Hz, BC 2000 Hz and Age highest. Impurity-based (MDI) importance is computed on training data and can favour features with many values, so trust the permutation result more. Linear coefficients flip sign between neighbouring frequencies because the inputs are correlated; don't read them as effects.
- **Diagnostics** use the selected hyperparameters without re-tuning per fold, so they're about 0.3 RMSE more optimistic than the primary result. Compare them only with each other:
  - **Feature subsets:** all 11 inputs (RMSE 9.08) beat BC + Age (9.50) and AC + Age (9.65). Removing Age clearly hurts (10.75).
  - **Young-age sensitivity:** only one flagged record (age 1) is in the training set. CV RMSE with it is 9.08 and without it 9.35, which is within the fold noise, so no measurable effect.
- **No clinical accuracy is claimed.** Typical errors are about 5 points (MAE), but misses of 30–50 points happen on the rare low scorers.

### Target investigation (EXPERIMENTAL): regression vs classification

Run `python -m src.models.target_investigation`. Results go to `reports/target_investigation.json` and `figures/target_investigation.png`.

- **Cut-off:** **no validated clinical cut-off was found for this test.** 90% is widely described in secondary and educational sources as the lower edge of "excellent / within normal limits" word recognition. It's often attributed to Goetzinger (1978), but that table couldn't be verified here. Published norms depend on degree of hearing loss and on the specific English word list ([example](https://pmc.ncbi.nlm.nih.gov/articles/PMC10583951)), while this dataset used an undocumented test, likely Turkish. So "reduced" (< 90%, i.e. 22 or fewer of 25 words) is a **descriptive, experimental label, not a clinical classification**.
- **Measurement noise:** 48 records (15%) are one word from the cut-off (88% or 92%). The exact 95% binomial intervals for 22/25 (68.8–97.5%) and 23/25 (74.0–99.0%) overlap almost entirely, so labels near the boundary are unreliable whatever the model ([Thornton & Raffin 1978; Carney & Schlauch 2007](https://pubs.asha.org/doi/10.1044/1092-4388(2007/084))).
- **Comparison:** same split, same CV folds and tuning inside each fold for every approach. Positive class = reduced (61 of 323).

| Approach (CV on training set) | ROC-AUC ± std | Balanced acc. | Sensitivity | Specificity |
|---|---|---|---|---|
| Random Forest classifier | 0.94 ± 0.05 | 0.86 | 0.81 | 0.90 |
| Regression (Gradient Boosting) thresholded at 90% | 0.91 ± 0.06 | 0.84 | 0.73 | 0.95 |
| Logistic regression | 0.90 ± 0.07 | 0.85 | 0.83 | 0.87 |
| Baseline | 0.50 | 0.50 | 0.00 | 1.00 |

- **Conclusion:** classification does **not** clearly beat thresholding the regression model; the differences are within the fold std. The regression model already captures the "reduced vs not" signal, and it keeps the full score without imposing an unvalidated boundary. **The regression model remains the app model.** Classification stays an experiment.

### Figures (`reports/figures/`)
`actual_vs_predicted.png`, `residuals.png`, `model_comparison.png`, `cv_results.png`, `feature_importance_rf.png`, `feature_correlation.png`, `learning_curve.png`, `target_investigation.png`.

## 8. Installation

```bash
cd hearing-assistant
python3.12 -m venv venv           # skip if venv/ already exists
source venv/bin/activate
pip install -r requirements.txt
```

In VS Code/Jupyter, select the `venv/bin/python` kernel.

## 9. Running the pipeline

```bash
python -m src.data.clean_data                # validated CSV, exclusions, validation report
python -m src.features.build_features        # feature CSV
python -m src.models.train                   # CV, tuning, holdout, figures, model + metadata (~45 s)
python -m src.models.target_investigation    # experimental regression vs classification (~45 s)
python -m pytest                             # all Python tests (ML pipeline + API)
```

`train.py` checks the processed CSV against the raw file by itself, so the first step is only needed for the validation report.

### Model metadata (`models/model_metadata.json`)
- **Model:** model type, hyperparameters, and feature names in their required order
- **Performance:**
  - `primary_performance`: CV MAE/RMSE/R² with fold std
  - `secondary_holdout_test`: single-split metrics
  - all-model CV table and selection margin
- **Training configuration:** split, stratification, CV scheme, search ranges, which selected values are at a range edge, random seed
- **Data:**
  - SHA-256 of the raw Excel and processed CSV, plus whether the CSV was rebuilt
  - dimensions
  - train/test row indices, both CSV positions and Excel rows
- **Environment:** Python, NumPy, pandas, scikit-learn and joblib versions
- **Also:** diagnostics, training-data input ranges, and limitations

It contains no individual records. Rebuilding the model from the metadata alone reproduces the saved model's predictions; a test checks this.

## 10. Generating predictions

```bash
python -m src.models.predict --example
python -m src.models.predict --input my_records.csv --output predictions.csv
python -m src.models.predict --input my_records.csv --allow-extra-columns   # pass an ID column through
```

From Python:
```python
from src.models.predict import predict, predict_with_flags
predict(df)              # numpy array of predicted percentages (0-100)
predict_with_flags(df)   # DataFrame: prediction + Outside_Training_Range + which columns
```

**Input validation is strict, and inputs are never silently changed:**
- The metadata file must exist; otherwise prediction fails with a clear error.
- The 11 features must be present with **exactly these names, in exactly this order**. Unknown columns are rejected unless `allow_extra_columns=True`.
- Values must be numeric, finite and non-missing. Text and True/False are rejected.
- **Age must be 0–120 and thresholds −10 to 120 dB HL.** Anything else is rejected, not clipped.
- Valid values outside the training range give an `OutsideTrainingRangeWarning` and a per-row flag.
- The model's own feature names are checked against the metadata.

## 11. Limitations and ethical considerations

- **Not a medical device.** Don't use it for diagnosis, screening, or hearing-aid fitting.
- **Small, single-source dataset:** 323 records from one hospital. Recruitment, diagnoses and hearing-aid use are unknown.
- **No participant IDs:** uniqueness can't be verified. Pairing is supported by evidence but not proven.
- **Ceiling effect:** 100% only means "at or above the test's limit". With 8 records below 50%, the model is least reliable exactly where accuracy would matter.
- **Test procedure unknown:** word list, presentation level and language aren't documented. 25-word scores carry wide binomial uncertainty (about ±10–15 points).
- **Performance estimates vary:** CV R² std is 0.20, and Gradient Boosting vs Random Forest is effectively a tie.
- **Two implausible young-age records** are kept and flagged.
- **Correlation, not causation:** feature importance shows what the model uses, not what causes poor speech understanding.
- **Privacy:** the published dataset is de-identified. The metadata stores aggregate statistics, input ranges and row indices only.
- **Security:** only load `.pkl` files you created. The saved model is tied to scikit-learn 1.9.1.

## 12. Web application

> Educational prototype only. Predictions are estimates from a limited research dataset and must not be used for diagnosis, screening, treatment, or hearing-aid settings. The model's cross-validation RMSE is approximately 9.34 percentage points, and errors can be substantially larger for some records.

This exact disclaimer appears on every page as a compact, low-emphasis line above the page title, on desktop and on mobile. The RMSE in it is read from `models/model_metadata.json`. The sidebar also has a short "Educational prototype · Not for diagnosis, screening or hearing-aid fitting" note. Prediction results are labelled "Model estimate" and described as educational estimates.

Screenshots of every page are at the [top of this README](#screenshots).

### Architecture

```text
React + TypeScript (Vite, :5173)  ──/api/* (Vite dev proxy)──▶  FastAPI (Uvicorn, :8000)
                                                                  │  loads once at startup:
                                                                  ├─ models/speech_discrimination_model.pkl   (via src.models.predict.load_model)
                                                                  ├─ models/model_metadata.json               (via src.models.predict.load_metadata)
                                                                  └─ data/processed/hearing_dataset_both_ears.csv (SHA-256 checked against metadata)
```

- **Backend (`backend/`).** A thin API over the existing pipeline. Every prediction goes through `src.models.predict.predict_with_flags()`. The API does not load the pickle itself or re-implement validation or prediction. Pydantic adds a first validation layer: strict numbers only, so strings, booleans, `NaN`/`Infinity`, missing fields and unknown fields are all rejected. `predict_with_flags()` then applies the pipeline's own range checks and training-range flags. If the model, metadata or dataset is missing, the server still starts but reports `degraded` on `/api/health`, and the affected endpoints return `503`.
- **Frontend (`frontend/`).** Seven pages: Overview, Audiogram, Speech Analysis (the educational speech-discrimination estimate), Dataset Explorer, Model Insights (model comparison, cross-validation, feature-set diagnostics and Random Forest permutation importance), Hearing Aids (general background) and About. The values shown come from the API. The UI does not hardcode any counts, metrics or predictions.
  - The Audiogram page has a collapsible **"How to read this audiogram"** guide (axes, symbols, PTA, missing values).
  - **"Download PDF Report"** builds an A4 report of the record shown, entirely in the browser with jsPDF (no data is
    sent anywhere). It contains the audiogram, both ears' measurements, the stored PTA values, "Not measured" for every
    missing value, the reading guide and the disclaimer. A model estimate is included only if one was made for that
    record, in a separate box labelled "Model estimate - not a measurement", with the model's limitations.

### Technology stack

| Layer | Tools |
|---|---|
| ML | Python 3.12, pandas, scikit-learn 1.9.1 (existing pipeline in `src/`) |
| API | FastAPI, Pydantic v2, Uvicorn |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Axios, Lucide icons, React Router, jsPDF (loaded on demand) |
| Tests | pytest + FastAPI TestClient, Vitest + Testing Library |

### API endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Status (`ok`/`degraded`), what loaded, and whether the dataset hash matches the metadata |
| GET | `/api/overview` | Record counts, CV metrics and limitations, taken from the dataset and the metadata |
| GET | `/api/participants` | Paginated records: Excel row, age, the four PTAs and both speech scores. Query parameters: `page`, `page_size` (1–500), `excel_row`, `min_age`, `max_age` |
| GET | `/api/participants/{source_excel_row}/audiogram` | Measured thresholds for both ears. Bone conduction is never reported at 250 or 8000 Hz because it was not measured there |
| GET | `/api/model/metadata` | Model type, features, CV and holdout metrics, training ranges and input limits, plus the CV model comparison, feature-set comparison and feature importance (the last only if `reports/feature_importance.csv` exists) |
| POST | `/api/predict` | JSON body containing exactly the 11 model features. Returns the estimate, any outside-training-range flags, warnings and CV metrics |

Interactive docs are at `http://127.0.0.1:8000/docs` while the backend is running.

All errors share one shape: `{"error": {"code": "...", "message": "...", "details": [...]}}`.

| Status | Meaning |
|---|---|
| 422 | Invalid input |
| 404 | Unknown record or route |
| 503 | A required resource is missing |

Example request:

```bash
curl -s -X POST http://127.0.0.1:8000/api/predict -H 'Content-Type: application/json' -d '{
  "Age": 45, "AC_250_Right": 20, "AC_500_Right": 25, "AC_1000_Right": 30, "AC_2000_Right": 40,
  "AC_4000_Right": 55, "AC_8000_Right": 60, "BC_500_Right": 15, "BC_1000_Right": 20,
  "BC_2000_Right": 30, "BC_4000_Right": 45}'
```

### Installing and running

You need Python 3.12 and Node.js 20.19+ or 22.12+ (tested with Node 24 and npm 11).

```bash
# 1. Backend (terminal 1), from the hearing-assistant/ folder
python3.12 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --reload --port 8000

# 2. Frontend (terminal 2)
cd frontend
npm ci
npm run dev            # http://localhost:5173
```

The Vite dev server proxies `/api` to `http://127.0.0.1:8000`, so no `.env` file is needed.

Optional configuration:

| Variable | Default | Use |
|---|---|---|
| `VITE_PROXY_TARGET` | `http://127.0.0.1:8000` | Backend address used by the dev proxy, e.g. `VITE_PROXY_TARGET=http://127.0.0.1:8765 npm run dev` |
| `VITE_API_BASE_URL` | empty (same origin) | Call the API directly from a built frontend. See `frontend/.env.example` |
| `HEARING_API_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated origins allowed by the backend |
| `HEARING_API_RATE_LIMIT` | `30/60` | Per-client limit on `POST /api/predict`, as `<requests>/<seconds>`. Over the limit: `429` with `Retry-After`. `0` turns it off |
| `HEARING_API_MAX_BODY_BYTES` | `16384` | Largest request body accepted (`413` above it). `0` turns it off |
| `HEARING_API_DOCS` | `true` | `false` hides `/docs`, `/redoc` and `/openapi.json` (the Docker image sets `false`) |
| `HEARING_FRONTEND_DIST` | not set | Path to `frontend/dist`. When set, the API process also serves the built app, with client-side routes falling back to `index.html` |

The `.env` files are git-ignored. Only `.env.example` is committed.

To build a production bundle:

```bash
cd frontend
npm run build      # outputs frontend/dist/
npm run preview
```

### Deployment (Docker)

The `Dockerfile` builds the frontend, then runs one process that serves the API and the built app from the same
origin, so no CORS setup is needed. It runs as a non-root user and has a health check on `/api/health`.

```bash
# From hearing-assistant/
docker build -t hearing-assistant .
docker run --rm -p 8000:8000 hearing-assistant          # open http://localhost:8000
```

The image sets these production defaults: API docs off, a rate limit of 30 predictions per minute per client, and
a 16 KB body limit. Override them with `-e NAME=value`. Notes for hosting it publicly:

- **Put it behind a reverse proxy that terminates HTTPS.** The container serves plain HTTP on port 8000.
- **Behind a proxy, set `FORWARDED_ALLOW_IPS` to the proxy's address** so the rate limit applies to real clients.
  It is uvicorn's own setting and defaults to `127.0.0.1`. Never set it to `*` on a directly exposed container:
  clients could then fake their address and get around the limit.
- **The rate limit is counted in memory, separately for each process.** Run one process per container, or limit
  at the proxy as well.
- **The image is about 1.2 GB.** It installs the full pinned `requirements.txt`, the same environment the tests
  run in, because the API imports the ML pipeline modules.

### Testing

```bash
# From hearing-assistant/ with the venv active
python -m pytest                 # ML pipeline, API and security tests
pip install -r requirements-dev.txt && pip-audit -r requirements.txt   # Python dependency vulnerability scan

# From hearing-assistant/frontend/
npm test                         # Vitest unit/component tests (jsdom, includes axe checks)
npm run typecheck                # TypeScript: app, config files and browser tests
npm run lint                     # oxlint
npm run format:check             # Prettier formatting check (npm run format to fix)
npm run build                    # type-check (tsc) + production build
```

#### Browser tests (accessibility, layout, key flows)

`npm run test:e2e` runs Playwright against the real app at 390, 768, 1024 and 1440 px wide. On every page it runs
axe (WCAG 2.x A/AA + best practice) and fails on serious or critical violations. It also checks for horizontal
overflow, keyboard navigation, visible focus, reduced motion, the mobile menu, and the audiogram, dataset and
prediction flows against the real API.

`e2e/a11y-manual.e2e.ts` automates part of the manual accessibility checklist:
- reflow at 320 CSS px wide (WCAG 1.4.10, the same as 400% zoom)
- increased text spacing (WCAG 1.4.12)
- heading structure: one `h1` and no skipped levels
- 4.5:1 contrast for chart text, which axe does not check
A real screen-reader pass (VoiceOver or NVDA) still needs a person.

To run the suite against the production Docker container instead of the dev servers:
`E2E_BASE_URL=http://localhost:8000 npm run test:e2e`.

```bash
# From hearing-assistant/frontend/ (first time only: download the WebKit engine)
npx playwright install webkit
npm run test:e2e                              # Google Chrome + WebKit, all four widths
npx playwright test --project=chrome-390      # a single browser/width
E2E_BROWSERS=chrome,firefox,webkit npm run test:e2e   # include Firefox (npx playwright install firefox)
```

- The `chrome` projects use the locally installed Google Chrome.
- `webkit` is Playwright's WebKit build. It is Safari's engine, not the Safari app.
- The backend (port 8000) and Vite dev server (port 5173) are reused if they are already running. Otherwise they are
  started automatically, which needs the `venv/` from the steps above.
- Results go to `frontend/test-results/`, with per-page axe findings in `test-results/axe/`. This folder is
  git-ignored.

The API tests cover:
- each endpoint, using real dataset values
- that the API passes the exact payload to `predict_with_flags()`, in feature order, with the preloaded model
- rejection of strings, booleans, null, NaN, out-of-range values, missing fields and unknown fields
- outside-training-range warnings
- 404 and 503 behaviour, and CORS
- that unexpected errors never expose internal details, and that malformed JSON is reported cleanly

The security tests (`tests/test_security.py`) cover:
- the body-size limit, including streamed bodies with no `Content-Length`
- the per-client rate limit: `429` with `Retry-After`, only on `/api/predict`, CORS preflight never limited,
  the window expiring, and CORS headers kept on `429`
- turning the API docs off
- serving the built frontend: assets with long caching, client-side routes, `/api/*` never shadowed, and no path
  traversal

### Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request. It has four jobs:
- **Backend:** pytest and a `pip-audit` scan of `requirements.txt`.
- **Frontend:** typecheck, lint, format check, Vitest, build and `npm audit`.
- **Browser tests:** Playwright in Chrome and WebKit, after the first two jobs pass.
- **Docker:** builds the image and checks that the container answers `/api/health` and serves the app.

The frontend tests cover:
- the validation rules
- audiogram series building, including no bone conduction at 250/8000 Hz
- the error mapping in the API client
- the prediction form: exactly 11 fields, values sent unchanged
- the prediction page: results, warnings and API errors
- the exact disclaimer text
- the audiogram chart: only measured points are drawn, gaps stay gaps, no BC at 250/8000 Hz, the inverted dB axis
  and equal octave spacing, and a screen-reader description of every value
- the audiogram page: default record, previous/next, Excel-row search, unknown rows, ear and BC toggles,
  "not measured" table cells, and the masking note
- the Dataset Explorer: Excel-row search, age filters, invalid ages, empty results, pagination, page size and
  keyboard row opening
- the Overview: metrics come from the API, placeholders when they are unavailable, loading and error/retry
- navigation: links, active state, the mobile menu (focus moves in, Tab is trapped, Escape closes and returns focus),
  the skip link, and the disclaimer on every page (with the RMSE from metadata)
- the About page: record counts are read from `/api/overview`
- `useAsync`: stale responses are ignored, and data is kept during a reload

### What the app does and does not show

- **Measured data and model estimates are kept apart.**
  - Dataset audiograms are labelled "Measured data".
  - Model output is labelled "Model estimate".
  - The chart on the prediction page is labelled "Not dataset measurements".
- **Audiograms follow the usual conventions.**
  - Frequencies are on a logarithmic axis, and the dB HL axis is inverted.
  - Right ear air conduction is a red O; left ear air conduction is a blue X.
  - Bone conduction is drawn with brackets. In the standard (ASHA) symbol set, `[ ]` mean *masked* bone conduction
    and `< >` mean unmasked. The dataset does not record whether masking was used, so every legend that shows bone
    conduction says so. The brackets should not be read as masked results.
  - Missing points are never interpolated or invented.
- **CV metrics are average errors over the dataset.** They are not a guaranteed range for an individual estimate.
- **The app uses only the regression model.** It has no classification model and no "good/poor" clinical cut-off.

## Project structure

```text
hearing-assistant/
├── data/raw/audio_dataset.xlsx
├── data/processed/                     # validated + feature CSVs, excluded_records.csv
├── models/                             # saved model + metadata
├── notebooks/                          # 01 exploration, 02 model results
├── reports/                            # validation report, tables, target investigation, figures/
├── docs/screenshots/                   # app screenshots used in this README
├── src/
│   ├── config.py                       # paths and constants
│   ├── data/load_data.py               # load sheets, translate columns, file hashes
│   ├── data/clean_data.py              # validate, combine, de-duplicate, staleness check
│   ├── features/build_features.py      # ABG, average ABG, PTA difference
│   └── models/
│       ├── train.py                    # CV, tuning, holdout, metadata
│       ├── evaluate.py                 # metrics, clipping, plots
│       ├── predict.py                  # strict validation + prediction
│       └── target_investigation.py     # experimental regression vs classification
├── backend/                            # FastAPI app
│   ├── main.py                         # app factory, CORS, startup resource loading
│   ├── schemas.py                      # Pydantic request/response models
│   ├── errors.py, dependencies.py      # error envelope, 503 guards
│   ├── routers/                        # info (health/overview/metadata), participants, predict
│   └── services/                       # resources, dataset queries, prediction (calls predict_with_flags)
├── frontend/                           # React + TypeScript + Vite app
│   ├── src/{api,components,context,hooks,lib,pages,test}/   # app + Vitest tests (*.test.ts[x])
│   ├── e2e/                            # Playwright browser tests (*.e2e.ts)
│   └── playwright.config.ts
├── tests/test_pipeline.py              # ML pipeline tests
├── tests/test_api.py                   # API tests
├── tests/test_security.py              # rate limit, body limit, docs toggle, frontend serving
├── Dockerfile, .dockerignore           # production image (API + built frontend)
├── .github/workflows/ci.yml            # CI: tests, lint, build, audits, browser tests, Docker
├── pytest.ini
├── requirements.txt                    # pinned runtime + notebook environment
└── requirements-dev.txt                # dev-only tools (pip-audit)
```

## Suggested next steps

1. Ask the dataset authors for participant IDs, the test protocol (word list, level, language) and the young-age records.
2. Validate on an independent dataset before drawing any conclusions.
3. If classification is pursued, use a cut-off validated for the specific test and language, ideally adjusted for degree of hearing loss.
4. Consider a properly validated prediction interval (e.g. conformal prediction). The CV RMSE is an average error, not a per-prediction range, so it should not be shown as "± RMSE".
