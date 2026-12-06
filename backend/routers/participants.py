"""Dataset records and measured audiograms."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from backend.dependencies import get_resources, require_dataset
from backend.errors import ApiError
from backend.schemas import AudiogramResponse, ParticipantPage
from backend.services import dataset_service
from backend.services.resources import Resources

router = APIRouter(prefix="/api/participants", tags=["participants"])


@router.get("", response_model=ParticipantPage)
def list_participants(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=500),
    excel_row: int | None = Query(None, ge=1, description="Exact Source_Excel_Row"),
    min_age: float | None = Query(None, ge=0, le=120),
    max_age: float | None = Query(None, ge=0, le=120),
    res: Resources = Depends(get_resources),
):
    if min_age is not None and max_age is not None and min_age > max_age:
        raise ApiError(422, "validation_error", "min_age must not be greater than max_age.",
                       [{"field": "min_age", "message": "must be <= max_age"}])
    return dataset_service.list_participants(require_dataset(res), page, page_size, excel_row, min_age, max_age)


@router.get("/{source_excel_row}/audiogram", response_model=AudiogramResponse)
def get_audiogram(source_excel_row: int, res: Resources = Depends(get_resources)):
    try:
        return dataset_service.audiogram(require_dataset(res), source_excel_row, res.metadata)
    except dataset_service.ParticipantNotFound as exc:
        raise ApiError(404, "participant_not_found", str(exc)) from None
