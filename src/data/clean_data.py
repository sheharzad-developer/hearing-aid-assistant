"""Validate, combine and clean the two ear sheets.

Design rules (see README "Dataset validation"):
* The raw Excel file is never modified.
* Nothing is removed silently. Every exclusion is written to
  `data/processed/excluded_records.csv` and to the validation report.
* Only *exact* duplicate combined records are removed.
* Suspicious values are FLAGGED, not deleted or "corrected", because we have
  no way to check them against the original clinical records.
* The dataset has no participant IDs. Whether row i in the right-ear sheet
  and row i in the left-ear sheet are the same person is assessed from the
  data each time the pipeline runs - the conclusion is computed, not fixed.

Row numbering
-------------
Every row reference in the report is an **Excel row number**: the row you see
when you open `audio_dataset.xlsx` (row 1 is the header, so the first
record is Excel row 2). Both sheets use the same numbering. The validated CSV
keeps this number in the `Source_Excel_Row` column, so any processed record
can be traced back to the spreadsheet.

Run as a script to rebuild the validated CSV and report:
    python -m src.data.clean_data
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

from src.config import (
    BC_FREQUENCIES,
    PROCESSED_DIR,
    RANDOM_STATE,
    RAW_DATA_PATH,
    REPORTS_DIR,
    VALIDATED_DATA_PATH,
)
from src.data.load_data import load_raw_sheets, sha256_file

EXCLUDED_RECORDS_PATH = PROCESSED_DIR / "excluded_records.csv"
SOURCE_ROW_COLUMN = "Source_Excel_Row"

# Plausible ranges used for flagging. These match the limits enforced at
# prediction time (src/models/predict.py).
THRESHOLD_RANGE_DB = (-10, 120)  # audiometers typically test -10 to 120 dB HL
AGE_RANGE = (0, 120)
SD_RANGE = (0.0, 1.0)  # speech discrimination stored as a proportion
PTA_FREQUENCIES = [500, 1000, 2000]  # verified: PTA = mean of these three
YOUNG_AGE_FLAG = 6  # screening choice (not a clinical rule) - see flag_young_ages
SRT_PTA_TOLERANCE_DB = 10  # commonly used agreement check between SRT and PTA
N_PERMUTATIONS = 200


def excel_row(index: int) -> int:
    """0-based position in a sheet -> Excel row number (header is row 1)."""
    return int(index) + 2


def excel_rows(indices) -> list[int]:
    return [excel_row(i) for i in indices]


def threshold_columns(df: pd.DataFrame) -> list[str]:
    """All frequency-specific AC/BC threshold columns."""
    return [c for c in df.columns if c.startswith(("AC_", "BC_")) and "PTA" not in c]


# --------------------------------------------------------------------------
# Ear pairing
# --------------------------------------------------------------------------
def _partial_corr(a: np.ndarray, b: np.ndarray, age: np.ndarray) -> float:
    """Correlation of a and b after removing a quadratic age trend from both."""
    design = np.c_[np.ones_like(age), age, age**2]

    def residual(v):
        coef, *_ = np.linalg.lstsq(design, v, rcond=None)
        return v - design @ coef

    return float(np.corrcoef(residual(a), residual(b))[0, 1])


def _share_sorted_within_age(df: pd.DataFrame, column: str, min_group: int = 3) -> float:
    """Share of age groups (size >= min_group) whose rows are sorted by `column`."""
    groups = [g[column] for _, g in df.groupby("Age") if len(g) >= min_group]
    if not groups:
        return float("nan")
    return float(np.mean([g.is_monotonic_increasing for g in groups]))


def check_row_alignment(
    right: pd.DataFrame, left: pd.DataFrame, n_permutations: int = N_PERMUTATIONS
) -> dict:
    """Assess, from the data, whether row i is the same person in both sheets.

    Evidence gathered:
    1. Do ages match row by row?
    2. Same-row right/left correlation of AC and BC PTA, compared with a
       permutation test that shuffles the left ear *within the same age*
       (so matching ages alone cannot explain the result).
    3. The same correlation after removing the age trend (partial correlation).
    4. Sort order: is each sheet sorted by its own values within age groups?
       If one sheet is sorted and the other merely follows its order, both
       sheets were probably split from one sorted table.
    """
    if len(right) != len(left):
        raise ValueError(f"Sheets have different lengths: {len(right)} vs {len(left)}")

    age = right["Age"].to_numpy(dtype=float)
    ages_match = bool((right["Age"].to_numpy() == left["Age"].to_numpy()).all())

    rng = np.random.default_rng(RANDOM_STATE)
    groups = [np.flatnonzero(age == a) for a in np.unique(age)]
    measures = {}
    for kind in ("AC_PTA", "BC_PTA"):
        r = right[f"{kind}_Right"].to_numpy(dtype=float)
        lft = left[f"{kind}_Left"].to_numpy(dtype=float)
        observed = float(np.corrcoef(r, lft)[0, 1])
        null = np.empty(n_permutations)
        for k in range(n_permutations):
            perm = np.arange(len(lft))
            for g in groups:
                perm[g] = rng.permutation(g)
            null[k] = np.corrcoef(r, lft[perm])[0, 1]
        measures[kind] = {
            "corr_same_row": round(observed, 3),
            "corr_shuffled_within_age_mean": round(float(null.mean()), 3),
            "corr_shuffled_within_age_95th_pct": round(float(np.quantile(null, 0.95)), 3),
            "permutation_p_value": round(float((1 + (null >= observed).sum()) / (n_permutations + 1)), 4),
            "partial_corr_controlling_age": round(_partial_corr(r, lft, age), 3),
        }

    sort_right = _share_sorted_within_age(right, "AC_PTA_Right")
    sort_left = _share_sorted_within_age(left, "AC_PTA_Left")

    # ---- Conclusion is derived from the numbers above ----
    p = max(m["permutation_p_value"] for m in measures.values())
    partial = min(m["partial_corr_controlling_age"] for m in measures.values())
    if not ages_match:
        status = "not_paired"
        text = "Ages differ between sheets on the same row: rows must NOT be treated as paired."
    elif p < 0.01 and partial > 0.2:
        status = "supported"
        text = (
            f"Evidence supports row pairing: ages match on every row, and same-row PTA "
            f"correlations exceed every within-age shuffle (p <= {p}; partial r >= {partial} "
            f"after removing age). This is statistical evidence, not proof - there are no participant IDs."
        )
    elif p < 0.05:
        status = "weak"
        text = f"Only weak evidence of row pairing (p = {p}); treat ears as unpaired for inference."
    else:
        status = "not_supported"
        text = f"No evidence that rows are paired beyond matching ages (p = {p}); treat ears as unpaired."

    sort_note = None
    if sort_right > 0.9 and sort_left < 0.5:
        sort_note = (
            f"The right-ear sheet is sorted by Age then AC_PTA_Right in {sort_right:.0%} of age groups, "
            f"while the left-ear sheet is sorted by its own AC_PTA_Left in only {sort_left:.0%}. "
            "The left sheet follows the right sheet's order, consistent with both sheets being split "
            "from one sorted table."
        )
    elif sort_left > 0.9 and sort_right > 0.9:
        sort_note = (
            "Both sheets are sorted by their own PTA within age groups. Such independent sorting "
            "could break row pairing - treat pairing with extra caution."
        )
        if status == "supported":
            status = "weak"

    return {
        "rows_right": len(right),
        "rows_left": len(left),
        "ages_match_row_by_row": ages_match,
        "evidence": measures,
        "share_age_groups_sorted_by_own_AC_PTA": {"right": round(sort_right, 3), "left": round(sort_left, 3)},
        "status": status,
        "conclusion": text,
        "sort_order_note": sort_note,
    }


# --------------------------------------------------------------------------
# Duplicates and value checks
# --------------------------------------------------------------------------
def find_exact_duplicates(df: pd.DataFrame) -> list[int]:
    """0-based positions of rows that exactly repeat an earlier row (first copy kept)."""
    return df.index[df.duplicated(keep="first")].tolist()


def describe_duplicates(df: pd.DataFrame) -> list[dict]:
    """For each exact duplicate: which Excel row is removed and which it copies."""
    out = []
    for i in find_exact_duplicates(df):
        first = int(df.index[(df == df.loc[i]).all(axis=1)][0])
        out.append({"excel_row_removed": excel_row(i), "exact_copy_of_excel_row": excel_row(first)})
    return out


def check_pta_derivation(df: pd.DataFrame, ear: str) -> dict:
    """Check whether the stored PTA equals the mean of 500/1000/2000 Hz."""
    out = {}
    for kind in ("AC", "BC"):
        computed = df[[f"{kind}_{f}_{ear}" for f in PTA_FREQUENCIES]].mean(axis=1)
        diff = (df[f"{kind}_PTA_{ear}"] - computed).abs()
        out[f"{kind}_PTA_{ear}"] = {
            "share_matching_mean_500_1000_2000": round(float((diff <= 0.5).mean()), 3),
            "mismatch_excel_rows": excel_rows(df.index[diff > 0.5]),  # PTA is stored rounded
        }
    return out


def flag_young_ages(df: pd.DataFrame) -> dict:
    """Flag very young participants who have speech-discrimination scores.

    Conventional word-recognition testing asks the listener to repeat or
    identify words. A score from a very young child (e.g. age 1) is unlikely
    to come from the same kind of test as adults', and could instead reflect
    an age-appropriate test, a data-entry error, or age in different units.
    The dataset cannot tell us which, so the records are KEPT and FLAGGED,
    and training reports a sensitivity check without them.
    The cut-off (< 6 years) is a screening choice, not a clinical rule.
    """
    young = df[df["Age"] < YOUNG_AGE_FLAG]
    return {
        "age_cutoff_years": YOUNG_AGE_FLAG,
        "records": [
            {
                "excel_row": excel_row(i),
                "age": int(row["Age"]),
                "speech_discrimination_right": float(row["Speech_Discrimination_Right"]),
                "speech_discrimination_left": float(row["Speech_Discrimination_Left"]),
            }
            for i, row in young.iterrows()
        ],
        "decision": "kept and flagged; cannot be verified from the dataset",
    }


def flag_suspicious_values(df: pd.DataFrame) -> dict:
    """Flag (not remove) values that are out of range or clinically odd."""
    flags: dict = {}

    th_cols = threshold_columns(df)
    lo, hi = THRESHOLD_RANGE_DB
    flags["thresholds_out_of_range"] = int((df[th_cols].lt(lo) | df[th_cols].gt(hi)).to_numpy().sum())
    flags["thresholds_not_multiple_of_5"] = int((df[th_cols] % 5 != 0).to_numpy().sum())
    flags["thresholds_at_minus_10_floor"] = int((df[th_cols] == -10).to_numpy().sum())
    flags["age_out_of_range"] = int((~df["Age"].between(*AGE_RANGE)).sum())

    for ear in ("Right", "Left"):
        sd = df[f"Speech_Discrimination_{ear}"]
        flags[f"sd_out_of_range_{ear}"] = int((~sd.between(*SD_RANGE)).sum())
        # Most scores are multiples of 0.04 (consistent with a 25-word list).
        frac = (sd * 25) % 1
        off_grid = ~(np.isclose(frac, 0) | np.isclose(frac, 1))
        flags[f"sd_not_multiple_of_0.04_{ear}"] = {
            "excel_rows": excel_rows(df.index[off_grid]),
            "values": sd[off_grid].round(3).tolist(),
        }

        # Bone conduction should not be much worse than air conduction.
        bad = {}
        for f in BC_FREQUENCIES:
            rows = df.index[df[f"BC_{f}_{ear}"] > df[f"AC_{f}_{ear}"] + 10]
            if len(rows):
                bad[f"{f}Hz"] = excel_rows(rows)
        flags[f"bc_exceeds_ac_by_more_than_10dB_{ear}"] = bad

        # SRT is normally close to the pure-tone average.
        gap = (df[f"Speech_Reception_Threshold_{ear}"] - df[f"AC_PTA_{ear}"]).abs()
        flags[f"srt_pta_disagree_by_more_than_{SRT_PTA_TOLERANCE_DB}dB_{ear}"] = excel_rows(
            df.index[gap > SRT_PTA_TOLERANCE_DB]
        )

    return flags


def iqr_outlier_counts(df: pd.DataFrame) -> dict[str, int]:
    """Count values outside 1.5 x IQR per column (informational only)."""
    num = df.select_dtypes("number")
    q1, q3 = num.quantile(0.25), num.quantile(0.75)
    iqr = q3 - q1
    counts = (num.lt(q1 - 1.5 * iqr) | num.gt(q3 + 1.5 * iqr)).sum()
    return {k: int(v) for k, v in counts.items() if v > 0}


def combine_ears(right: pd.DataFrame, left: pd.DataFrame) -> pd.DataFrame:
    """Put both ears side by side, keeping a single shared Age column."""
    if not (right["Age"].to_numpy() == left["Age"].to_numpy()).all():
        raise ValueError("Ages do not match row by row; refusing to combine sheets.")
    return pd.concat([right, left.drop(columns="Age")], axis=1)


# --------------------------------------------------------------------------
# Build
# --------------------------------------------------------------------------
def build_validated_dataset(
    path: Path = RAW_DATA_PATH,
) -> tuple[pd.DataFrame, dict, pd.DataFrame]:
    """Load, check, combine and de-duplicate.

    Returns (clean_df, report, excluded_df). `clean_df` starts with a
    `Source_Excel_Row` column so every record stays traceable.
    """
    right, left = load_raw_sheets(path)
    alignment = check_row_alignment(right, left)
    if alignment["status"] == "not_paired":
        raise ValueError(alignment["conclusion"])

    combined = combine_ears(right, left)
    duplicates = describe_duplicates(combined)

    report: dict = {
        "source": "Mendeley Data, DOI 10.17632/662j59nd4r.1 (CC BY 4.0)",
        "raw_file_sha256": sha256_file(path),
        "row_numbering": "All row references are Excel row numbers (header = row 1, first record = row 2), "
                         "identical in both sheets. The validated CSV keeps them in 'Source_Excel_Row'.",
        "participant_ids_present": False,
        "row_alignment": alignment,
        "duplicates_within_right_sheet_excel_rows": [d["excel_row_removed"] for d in describe_duplicates(right)],
        "duplicates_within_left_sheet_excel_rows": [d["excel_row_removed"] for d in describe_duplicates(left)],
        "missing_values_total": int(combined.isna().to_numpy().sum()),
        "dtypes": {str(k): int(v) for k, v in combined.dtypes.value_counts().items()},
        "pta_derivation": {**check_pta_derivation(combined, "Right"), **check_pta_derivation(combined, "Left")},
        "young_age_records": flag_young_ages(combined),
        "suspicious_value_flags": flag_suspicious_values(combined),
        "iqr_outlier_counts": iqr_outlier_counts(combined),
    }

    # Remove ONLY exact duplicate combined records, and record why.
    dup_positions = find_exact_duplicates(combined)
    reason = (
        "Exact duplicate: all 31 values (age + both ears) identical to an earlier record, and the "
        "same row is duplicated in both sheets. Two different people matching on all 31 values is "
        "very unlikely, so this is treated as a double entry. Note: the dataset description says "
        "'324 individuals', so if both were genuinely distinct people this removal loses one record."
    )
    excluded = combined.loc[dup_positions].copy()
    excluded.insert(0, SOURCE_ROW_COLUMN, excel_rows(dup_positions))
    excluded.insert(1, "Exclusion_Reason", [
        f"Exact copy of Excel row {d['exact_copy_of_excel_row']}" for d in duplicates
    ])
    report["excluded_records"] = [{**d, "reason": reason} for d in duplicates]

    kept_positions = combined.index.difference(dup_positions)
    clean = combined.loc[kept_positions].reset_index(drop=True)
    clean.insert(0, SOURCE_ROW_COLUMN, excel_rows(kept_positions))

    report["rows_before"] = len(combined)
    report["rows_after"] = len(clean)
    report["note_on_participants"] = (
        f"{len(clean)} records remain. The dataset description says the data covers 324 individuals, "
        "but there are no participant IDs, so uniqueness cannot be verified (e.g. repeat visits)."
    )
    return clean, report, excluded.reset_index(drop=True)


def ensure_validated_dataset(
    raw_path: Path = RAW_DATA_PATH, csv_path: Path = VALIDATED_DATA_PATH
) -> tuple[pd.DataFrame, str]:
    """Return the validated dataset, rebuilding the CSV if it is missing or stale.

    "Stale" means the CSV on disk differs from what the current raw Excel file
    produces. Rebuilding is cheap, so we always rebuild in memory and compare.
    Returns (df, status) with status in {"up_to_date", "rebuilt_missing", "rebuilt_stale"}.
    """
    fresh, _, _ = build_validated_dataset(raw_path)
    csv_path = Path(csv_path)

    if not csv_path.exists():
        status = "rebuilt_missing"
    else:
        on_disk = pd.read_csv(csv_path)
        try:
            pd.testing.assert_frame_equal(on_disk, fresh, check_dtype=False)
            return on_disk, "up_to_date"
        except AssertionError:
            status = "rebuilt_stale"

    csv_path.parent.mkdir(parents=True, exist_ok=True)
    fresh.to_csv(csv_path, index=False)
    return pd.read_csv(csv_path), status


def main() -> None:
    clean, report, excluded = build_validated_dataset()

    VALIDATED_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    clean.to_csv(VALIDATED_DATA_PATH, index=False)
    excluded.to_csv(EXCLUDED_RECORDS_PATH, index=False)
    report["processed_file_sha256"] = sha256_file(VALIDATED_DATA_PATH)

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    report_path = REPORTS_DIR / "data_validation_report.json"
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False))

    print(f"Saved validated dataset: {VALIDATED_DATA_PATH} {clean.shape}")
    print(f"Saved excluded records:  {EXCLUDED_RECORDS_PATH} ({len(excluded)} row(s))")
    print(f"Saved validation report: {report_path}")
    print(f"Ear pairing: {report['row_alignment']['status']}")


if __name__ == "__main__":
    main()
