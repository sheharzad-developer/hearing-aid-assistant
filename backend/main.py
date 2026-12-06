"""Hearing Assistant API (educational prototype).

Run from the `hearing-assistant/` folder:
    uvicorn backend.main:app --reload --port 8000

Interactive docs: http://localhost:8000/docs
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.errors import register_error_handlers
from backend.routers import info, participants, predict
from backend.services.resources import FEATURE_IMPORTANCE_PATH, load_resources
from src.config import METADATA_PATH, MODEL_PATH, VALIDATED_DATA_PATH

DEFAULT_CORS = "http://localhost:5173,http://127.0.0.1:5173"


def create_app(
    model_path: Path = MODEL_PATH,
    metadata_path: Path = METADATA_PATH,
    data_path: Path = VALIDATED_DATA_PATH,
    importance_path: Path = FEATURE_IMPORTANCE_PATH,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        # Load model, metadata and dataset once; reused by every request.
        app.state.resources = load_resources(model_path, metadata_path, data_path, importance_path)
        yield

    app = FastAPI(
        title="Hearing Assistant API",
        description="Educational prototype - not for diagnosis, screening, treatment or hearing-aid settings.",
        version="1.0.0",
        lifespan=lifespan,
    )

    origins = [o.strip() for o in os.getenv("HEARING_API_CORS_ORIGINS", DEFAULT_CORS).split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    register_error_handlers(app)
    app.include_router(info.router)
    app.include_router(participants.router)
    app.include_router(predict.router)
    return app


app = create_app()
