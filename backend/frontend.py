"""Optionally serve the built React app (frontend/dist) from the API process.

Enabled only when a dist folder is given (HEARING_FRONTEND_DIST, or create_app(frontend_dist=...)), e.g. in the
Docker image. In development the Vite dev server serves the frontend instead.

- Real files (index.html, /assets/*, favicon.svg) are served directly.
- Any other non-API path returns index.html so client-side routes (/audiogram, /dataset, ...) work on reload.
- /api/* is never shadowed: unknown API paths still get the JSON 404 error envelope.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


def mount_frontend(app: FastAPI, dist: Path) -> None:
    dist = dist.resolve()
    index = dist / "index.html"
    if not index.is_file():
        raise RuntimeError(f"Frontend build not found at {index}. Run `npm run build` in frontend/ first.")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str, request: Request):
        if full_path == "api" or full_path.startswith("api/"):
            raise StarletteHTTPException(status_code=404, detail="Not Found")
        candidate = (dist / full_path).resolve()
        # Only serve files inside dist (no path traversal); everything else falls back to the app shell.
        if full_path and candidate.is_file() and candidate.is_relative_to(dist):
            # Hashed build assets never change; index.html must always be revalidated.
            cache = "public, max-age=31536000, immutable" if full_path.startswith("assets/") else "no-cache"
            return FileResponse(candidate, headers={"Cache-Control": cache})
        return FileResponse(index, headers={"Cache-Control": "no-cache"})
