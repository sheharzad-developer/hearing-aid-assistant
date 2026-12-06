"""Load the raw Excel workbook and translate its Turkish column names."""

from __future__ import annotations

import hashlib
from pathlib import Path

import pandas as pd

from src.config import LEFT_SHEET, RAW_DATA_PATH, RIGHT_SHEET

# Turkish measurement name -> English name (ear suffix is added separately).
#   Yas                   = age
#   SafsesOrtalamaHava    = pure-tone average, air conduction
#   SafsesOrtalamaKemik   = pure-tone average, bone conduction
#   KonusmayiAlmaEsigi    = speech reception threshold (SRT)
#   EnRahatSesYuksekligi  = most comfortable loudness level (MCL)
#   HavaNNNN / KemikNNNN  = air / bone conduction threshold at NNNN Hz
#   KonusmayiAyirtetme    = speech discrimination score
TRANSLATION = {
    "SafsesOrtalamaHava": "AC_PTA",
    "SafsesOrtalamaKemik": "BC_PTA",
    "KonusmayiAlmaEsigi": "Speech_Reception_Threshold",
    "EnRahatSesYuksekligi": "Most_Comfortable_Level",
    "KonusmayiAyirtetme": "Speech_Discrimination",
}

EAR_SUFFIXES = {"Sag": "Right", "Sol": "Left"}


def translate_column(column: str) -> str:
    """Translate one Turkish column name, e.g. 'Hava500Sag' -> 'AC_500_Right'."""
    if column == "Yas":
        return "Age"

    for turkish, english in EAR_SUFFIXES.items():
        if column.endswith(turkish):
            base, ear = column[: -len(turkish)], english
            break
    else:
        raise ValueError(f"Column '{column}' has no recognised ear suffix (Sag/Sol).")

    if base in TRANSLATION:
        name = TRANSLATION[base]
    elif base.startswith("Hava") and base[4:].isdigit():
        name = f"AC_{base[4:]}"
    elif base.startswith("Kemik") and base[5:].isdigit():
        name = f"BC_{base[5:]}"
    else:
        raise ValueError(f"Unknown measurement in column '{column}'.")

    return f"{name}_{ear}"


def load_sheet(sheet_name: str, path: Path = RAW_DATA_PATH) -> pd.DataFrame:
    """Load one ear's sheet with English column names."""
    if not Path(path).exists():
        raise FileNotFoundError(f"Raw dataset not found at {path}")
    df = pd.read_excel(path, sheet_name=sheet_name)
    return df.rename(columns=translate_column)


def load_raw_sheets(path: Path = RAW_DATA_PATH) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return (right_ear_df, left_ear_df) exactly as stored, but translated."""
    return load_sheet(RIGHT_SHEET, path), load_sheet(LEFT_SHEET, path)


def sha256_file(path: Path) -> str:
    """SHA-256 fingerprint of a file, used to detect changed or stale data."""
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"Cannot hash missing file: {path}")
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_sha256(path: Path, expected: str) -> None:
    """Raise ValueError if the file's hash differs from `expected`."""
    actual = sha256_file(path)
    if actual != expected:
        raise ValueError(
            f"Hash mismatch for {path}: expected {expected[:12]}..., got {actual[:12]}... "
            "The file has changed since the model was trained."
        )
