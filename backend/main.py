"""Hearing Assistant API (educational prototype).

Run from the `hearing-assistant/` folder:
    uvicorn backend.main:app --reload --port 8000

Interactive docs: http://localhost:8000/docs (disable with HEARING_API_DOCS=false)

Production-related settings (environment variables):
    HEARING_API_CORS_ORIGINS    comma-separated allowed origins
    HEARING_API_RATE_LIMIT      per-client limit on POST /api/predict, "<requests>/<seconds>" (default 30/60; 0 = off)
    HEARING_API_MAX_BODY_BYTES  maximum request body size in bytes (default 16384; 0 = off)
    HEARING_API_DOCS            "false" hides /docs, /redoc and /openapi.json
    HEARING_FRONTEND_DIST       path to frontend/dist to serve the built app from this process
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.errors import register_error_handlers
from backend.frontend import mount_frontend
from backend.routers import info, participants, predict
from backend.security import BodySizeLimitMiddleware, RateLimitMiddleware, settings_from_env
from backend.services.resources import FEATURE_IMPORTANCE_PATH, load_resources
from src.config import METADATA_PATH, MODEL_PATH, VALIDATED_DATA_PATH

DEFAULT_CORS = "http://localhost:5173,http://127.0.0.1:5173"


def create_app(
    model_path: Path = MODEL_PATH,
    metadata_path: Path = METADATA_PATH,
    data_path: Path = VALIDATED_DATA_PATH,
    importance_path: Path = FEATURE_IMPORTANCE_PATH,
    *,
    rate_limit: tuple[int, float] | None = None,
    max_body_bytes: int | None = None,
    docs_enabled: bool | None = None,
    frontend_dist: Path | str | None = None,
) -> FastAPI:
    """Build the app. Keyword settings default to the environment variables listed in the module docstring."""
    env = settings_from_env()
    rate_limit = env["rate_limit"] if rate_limit is None else rate_limit
    max_body_bytes = env["max_body_bytes"] if max_body_bytes is None else max_body_bytes
    docs_enabled = env["docs_enabled"] if docs_enabled is None else docs_enabled
    frontend_dist = env["frontend_dist"] if frontend_dist is None else frontend_dist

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
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
    )

    # Starlette runs the last-added middleware first. Order (outer -> inner): CORS, body-size limit, rate limit.
    # CORS stays outermost so 413/429 responses still carry CORS headers and browsers can read the message.
    requests, window = rate_limit
    app.add_middleware(RateLimitMiddleware, requests=requests, window_seconds=window)
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=max_body_bytes)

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
    if frontend_dist:
        mount_frontend(app, Path(frontend_dist))  # registered last so API routes always win
    return app


app = create_app()
