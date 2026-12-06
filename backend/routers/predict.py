"""Speech discrimination prediction (delegates to the existing predict_with_flags)."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from backend.dependencies import get_resources, require_metadata, require_model
from backend.errors import ApiError
from backend.routers.info import _cv
from backend.schemas import PredictionRequest, PredictionResponse
from backend.services.prediction_service import disclaimer, run_prediction
from backend.services.resources import Resources
from src.models.predict import InputValidationError

router = APIRouter(prefix="/api", tags=["prediction"])


@router.post("/predict", response_model=PredictionResponse)
def predict(body: PredictionRequest, res: Resources = Depends(get_resources)):
    metadata = require_metadata(res)
    model = require_model(res)
    try:
        result = run_prediction(body.model_dump(), model, metadata)
    except InputValidationError as exc:
        details = [{"field": None, "message": line.strip()} for line in str(exc).splitlines()[1:] if line.strip()]
        raise ApiError(422, "invalid_input", str(exc).splitlines()[0], details) from None
    except KeyError as exc:
        raise ApiError(422, "missing_feature", str(exc).strip("\"'")) from None
    except FileNotFoundError as exc:
        raise ApiError(503, "model_unavailable", str(exc)) from None

    return {
        **result,
        "cv_metrics": _cv(metadata),
        "model_type": metadata["model_type"],
        "disclaimer": disclaimer(metadata),
    }
