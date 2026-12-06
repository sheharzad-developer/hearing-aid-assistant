"""Engineered features. Original measurements are always kept.

Feature dictionary
------------------
ABG_<f>_<Ear>       Air-bone gap at frequency f = AC_<f> - BC_<f>  (dB).
                    Only for 500, 1000, 2000, 4000 Hz - the frequencies where
                    bone conduction was actually measured.
Average_ABG_<Ear>   Mean of the four ABG values for that ear (dB).
PTA_Ear_Difference  AC_PTA_Right - AC_PTA_Left (dB). Positive = right ear worse.
                    Only meaningful if rows are truly paired (see README).

None of these engineered features are used as model inputs for the
speech-discrimination model: they are linear combinations of thresholds that
are already inputs, so they add no new information for the models (and the
PTA difference mixes in the left ear, whose pairing is unverified).

Run as a script to write the feature CSV:
    python -m src.features.build_features
"""

from __future__ import annotations

import pandas as pd

from src.config import ABG_FREQUENCIES, FEATURES_DATA_PATH, VALIDATED_DATA_PATH

EARS = ("Right", "Left")


def add_air_bone_gaps(df: pd.DataFrame) -> pd.DataFrame:
    """Add ABG_<f>_<Ear> and Average_ABG_<Ear> columns."""
    out = df.copy()
    for ear in EARS:
        abg_cols = []
        for f in ABG_FREQUENCIES:
            ac, bc = f"AC_{f}_{ear}", f"BC_{f}_{ear}"
            missing = [c for c in (ac, bc) if c not in out.columns]
            if missing:
                raise KeyError(f"Cannot compute ABG at {f} Hz; missing {missing}")
            out[f"ABG_{f}_{ear}"] = out[ac] - out[bc]
            abg_cols.append(f"ABG_{f}_{ear}")
        out[f"Average_ABG_{ear}"] = out[abg_cols].mean(axis=1)
    return out


def add_pta_ear_difference(df: pd.DataFrame) -> pd.DataFrame:
    """Add PTA_Ear_Difference = AC_PTA_Right - AC_PTA_Left."""
    out = df.copy()
    out["PTA_Ear_Difference"] = out["AC_PTA_Right"] - out["AC_PTA_Left"]
    return out


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Apply all feature engineering steps."""
    return add_pta_ear_difference(add_air_bone_gaps(df))


def main() -> None:
    if not VALIDATED_DATA_PATH.exists():
        raise FileNotFoundError(
            f"{VALIDATED_DATA_PATH} not found. Run `python -m src.data.clean_data` first."
        )
    df = build_features(pd.read_csv(VALIDATED_DATA_PATH))
    df.to_csv(FEATURES_DATA_PATH, index=False)
    print(f"Saved feature dataset: {FEATURES_DATA_PATH} {df.shape}")


if __name__ == "__main__":
    main()
