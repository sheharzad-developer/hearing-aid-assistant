"""Shared FastAPI dependencies for accessing preloaded resources."""

from __future__ import annotations

from fastapi import Request

from backend.errors import ApiError
from backend.services.resources import Resources


def get_resources(request: Request) -> Resources:
    return request.app.state.resources


def require_metadata(res: Resources) -> dict:
    if res.metadata is None:
        raise ApiError(503, "metadata_unavailable", "Model metadata is not available. Run `python -m src.models.train`.")
    return res.metadata


def require_model(res: Resources):
    if res.model is None:
        raise ApiError(503, "model_unavailable", "The trained model is not available. Run `python -m src.models.train`.")
    return res.model


def require_dataset(res: Resources):
    if res.dataset is None:
        raise ApiError(503, "dataset_unavailable", "The validated dataset is not available. Run `python -m src.data.clean_data`.")
    return res.dataset
