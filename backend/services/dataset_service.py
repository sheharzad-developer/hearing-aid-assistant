"""Read-only queries over the validated dataset (actual measured values only)."""

from __future__ import annotations

import math

import pandas as pd

from src.config import AC_FREQUENCIES, BC_FREQUENCIES, FEATURE_COLUMNS
from src.data.clean_data import SOURCE_ROW_COLUMN

EARS = ("Right", "Left")
BC_NOT_MEASURED_HZ = [f for f in AC_FREQUENCIES if f not in BC_FREQUENCIES]


class ParticipantNotFound(LookupError):
    pass


def _pct(value: float) -> float:
    return round(float(value) * 100, 2)


def summary_row(row: pd.Series) -> dict:
    return {
        "source_excel_row": int(row[SOURCE_ROW_COLUMN]),
        "age": float(row["Age"]),
        "ac_pta_right": float(row["AC_PTA_Right"]),
        "bc_pta_right": float(row["BC_PTA_Right"]),
        "ac_pta_left": float(row["AC_PTA_Left"]),
        "bc_pta_left": float(row["BC_PTA_Left"]),
        "speech_discrimination_right_pct": _pct(row["Speech_Discrimination_Right"]),
        "speech_discrimination_left_pct": _pct(row["Speech_Discrimination_Left"]),
    }


def list_participants(
    df: pd.DataFrame,
    page: int = 1,
    page_size: int = 25,
    excel_row: int | None = None,
    min_age: float | None = None,
    max_age: float | None = None,
) -> dict:
    """Filter by exact Excel row and/or age range, then paginate."""
    view = df
    if excel_row is not None:
        view = view[view[SOURCE_ROW_COLUMN] == excel_row]
    if min_age is not None:
        view = view[view["Age"] >= min_age]
    if max_age is not None:
        view = view[view["Age"] <= max_age]

    total = len(view)
    total_pages = max(1, math.ceil(total / page_size))
    start = (page - 1) * page_size
    items = [summary_row(r) for _, r in view.iloc[start : start + page_size].iterrows()]
    return {"items": items, "total": total, "page": page, "page_size": page_size, "total_pages": total_pages}


def get_record(df: pd.DataFrame, source_excel_row: int) -> pd.Series:
    match = df[df[SOURCE_ROW_COLUMN] == source_excel_row]
    if len(match) != 1:
        raise ParticipantNotFound(
            f"No record with Source_Excel_Row {source_excel_row}. Valid rows run from "
            f"{int(df[SOURCE_ROW_COLUMN].min())} to {int(df[SOURCE_ROW_COLUMN].max())} "
            "(row 229 was removed as an exact duplicate)."
        )
    return match.iloc[0]


def ear_audiogram(row: pd.Series, ear: str) -> dict:
    """Only frequencies that were actually measured are returned - no interpolation."""
    return {
        "air_conduction": [{"frequency_hz": f, "db_hl": float(row[f"AC_{f}_{ear}"])} for f in AC_FREQUENCIES],
        "bone_conduction": [{"frequency_hz": f, "db_hl": float(row[f"BC_{f}_{ear}"])} for f in BC_FREQUENCIES],
        "ac_pta": float(row[f"AC_PTA_{ear}"]),
        "bc_pta": float(row[f"BC_PTA_{ear}"]),
        "speech_reception_threshold": float(row[f"Speech_Reception_Threshold_{ear}"]),
        "most_comfortable_level": float(row[f"Most_Comfortable_Level_{ear}"]),
        "speech_discrimination_pct": _pct(row[f"Speech_Discrimination_{ear}"]),
    }


def audiogram(df: pd.DataFrame, source_excel_row: int, metadata: dict | None) -> dict:
    row = get_record(df, source_excel_row)
    used_in_training = None
    if metadata is not None:
        train_rows = metadata.get("data", {}).get("train_excel_rows")
        if train_rows is not None:
            used_in_training = source_excel_row in set(train_rows)
    return {
        "source_excel_row": source_excel_row,
        "age": float(row["Age"]),
        "measured": True,
        "right": ear_audiogram(row, "Right"),
        "left": ear_audiogram(row, "Left"),
        "bone_conduction_not_measured_hz": BC_NOT_MEASURED_HZ,
        "used_in_model_training": used_in_training,
        # The record's own values in model feature order, for "estimate this record".
        "model_input": {c: float(row[c]) for c in FEATURE_COLUMNS},
    }
