# Hearing Assistant: API + built frontend in one image (educational prototype).
#
#   docker build -t hearing-assistant .
#   docker run --rm -p 8000:8000 hearing-assistant      # open http://localhost:8000
#
# The image serves the React app and the API from the same origin, so no CORS configuration is needed.

# ---- 1. Build the frontend -------------------------------------------------------------------------------------
FROM node:24-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 2. Python runtime -----------------------------------------------------------------------------------------
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    MPLCONFIGDIR=/tmp/matplotlib
WORKDIR /app

COPY requirements.txt ./
RUN pip install -r requirements.txt

# Application code and the artifacts the API loads at startup (model, metadata, validated dataset, reports).
COPY src/ src/
COPY backend/ backend/
COPY models/ models/
COPY data/ data/
COPY reports/ reports/
COPY --from=frontend /app/frontend/dist frontend/dist

RUN useradd --create-home --uid 10001 app
USER app

# Production defaults; override any of them with `docker run -e NAME=value`.
ENV HEARING_FRONTEND_DIST=/app/frontend/dist \
    HEARING_API_DOCS=false \
    HEARING_API_RATE_LIMIT=30/60 \
    HEARING_API_MAX_BODY_BYTES=16384

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)"

# --proxy-headers: trust X-Forwarded-For only from the proxies listed in FORWARDED_ALLOW_IPS (uvicorn's own
# variable; default 127.0.0.1). Set it to your reverse proxy's address when deploying behind one. Never use "*"
# on a directly exposed container: clients could then fake their address and bypass the rate limit.
ENV FORWARDED_ALLOW_IPS=127.0.0.1
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
