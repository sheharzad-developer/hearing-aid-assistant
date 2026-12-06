"""Project-wide paths and constants.

Keeping these in one place means scripts, notebooks and tests all agree on
where files live and which columns are used.
"""

from pathlib import Path

# Project root = the folder that contains `src/`
PROJECT_ROOT = Path(__file__).resolve().parents[1]

RAW_DATA_PATH = PROJECT_ROOT / "data" / "raw" / "audio_dataset.xlsx"
PROCESSED_DIR = PROJECT_ROOT / "data" / "processed"
VALIDATED_DATA_PATH = PROCESSED_DIR / "hearing_dataset_both_ears.csv"
FEATURES_DATA_PATH = PROCESSED_DIR / "hearing_dataset_features.csv"

MODELS_DIR = PROJECT_ROOT / "models"
MODEL_PATH = MODELS_DIR / "speech_discrimination_model.pkl"
METADATA_PATH = MODELS_DIR / "model_metadata.json"

REPORTS_DIR = PROJECT_ROOT / "reports"
FIGURES_DIR = REPORTS_DIR / "figures"

# Excel sheet names (Turkish): "Sağ kulak" = right ear, "Sol kulak" = left ear
RIGHT_SHEET = "Sağ_kulak"
LEFT_SHEET = "Sol_kulak"

# Reproducibility
RANDOM_STATE = 42
TEST_SIZE = 0.20

# Frequencies present in the dataset (Hz). Bone conduction (BC) was NOT
# measured at 250 Hz or 8000 Hz, so we never compute ABG at those frequencies.
AC_FREQUENCIES = [250, 500, 1000, 2000, 4000, 8000]
BC_FREQUENCIES = [500, 1000, 2000, 4000]
ABG_FREQUENCIES = BC_FREQUENCIES

# --- Machine learning setup -------------------------------------------------
TARGET_COLUMN = "Speech_Discrimination_Right"
# The raw target is a proportion (0-1). We multiply by 100 so errors are
# reported in "percentage points", which is easier to read.
TARGET_SCALE = 100.0

FEATURE_COLUMNS = (
    ["Age"]
    + [f"AC_{f}_Right" for f in AC_FREQUENCIES]
    + [f"BC_{f}_Right" for f in BC_FREQUENCIES]
)
