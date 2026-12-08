"""Production hardening: body-size limit, rate limiting, docs toggle, and serving the built frontend."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.main import create_app
from backend.security import parse_rate_limit
from src.config import METADATA_PATH, MODEL_PATH, VALIDATED_DATA_PATH
from src.models.predict import EXAMPLE_RECORD

pytestmark = pytest.mark.skipif(
    not (MODEL_PATH.exists() and METADATA_PATH.exists() and VALIDATED_DATA_PATH.exists()),
    reason="run the ML pipeline first",
)

PAYLOAD = {k: float(v) for k, v in EXAMPLE_RECORD.items()}


def _client(**kwargs) -> TestClient:
    kwargs.setdefault("rate_limit", (0, 0))
    return TestClient(create_app(**kwargs))


# ---- body size -----------------------------------------------------------------------------------------------


def test_oversized_body_is_rejected_with_413_envelope():
    with _client(max_body_bytes=1024) as c:
        resp = c.post("/api/predict", content=b"{" + b" " * 5000 + b"}", headers={"Content-Type": "application/json"})
    assert resp.status_code == 413
    assert resp.json()["error"]["code"] == "payload_too_large"


def test_oversized_chunked_body_without_content_length_is_rejected():
    def chunks():
        for _ in range(10):
            yield b" " * 500

    with _client(max_body_bytes=1024) as c:
        resp = c.post("/api/predict", content=chunks(), headers={"Content-Type": "application/json"})
    assert resp.status_code == 413
    assert resp.json()["error"]["code"] == "payload_too_large"


def test_normal_prediction_fits_within_the_default_body_limit():
    with _client() as c:
        resp = c.post("/api/predict", json=PAYLOAD)
    assert resp.status_code == 200


# ---- rate limiting -------------------------------------------------------------------------------------------


def test_predict_is_rate_limited_per_client_with_retry_after():
    with _client(rate_limit=(3, 60)) as c:
        codes = [c.post("/api/predict", json=PAYLOAD).status_code for _ in range(4)]
        assert codes == [200, 200, 200, 429]
        resp = c.post("/api/predict", json=PAYLOAD)
    assert resp.status_code == 429
    assert resp.json()["error"]["code"] == "rate_limited"
    assert 1 <= int(resp.headers["retry-after"]) <= 60


def test_rate_limit_applies_only_to_predict():
    with _client(rate_limit=(1, 60)) as c:
        assert all(c.get("/api/health").status_code == 200 for _ in range(5))
        assert all(c.get("/api/participants").status_code == 200 for _ in range(5))


def test_rate_limited_response_keeps_cors_headers():
    origin = "http://localhost:5173"
    with _client(rate_limit=(1, 60)) as c:
        c.post("/api/predict", json=PAYLOAD, headers={"Origin": origin})
        resp = c.post("/api/predict", json=PAYLOAD, headers={"Origin": origin})
    assert resp.status_code == 429
    assert resp.headers.get("access-control-allow-origin") == origin


def test_cors_preflight_is_never_rate_limited():
    headers = {"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"}
    with _client(rate_limit=(1, 60)) as c:
        assert all(c.options("/api/predict", headers=headers).status_code == 200 for _ in range(3))


def test_rate_limit_window_expires():
    import asyncio

    from backend.security import RateLimitMiddleware

    async def ok_app(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"ok"})

    now = [0.0]
    limiter = RateLimitMiddleware(ok_app, requests=2, window_seconds=10, clock=lambda: now[0])
    scope = {"type": "http", "path": "/api/predict", "method": "POST", "client": ("1.2.3.4", 1), "headers": []}

    def status() -> int:
        sent = []

        async def receive():
            return {"type": "http.request", "body": b""}

        async def send(msg):
            sent.append(msg)

        asyncio.run(limiter(scope, receive, send))
        return sent[0]["status"]

    assert [status(), status(), status()] == [200, 200, 429]
    now[0] = 10.5  # the first two hits have left the 10-second window
    assert status() == 200
    other = dict(scope, client=("5.6.7.8", 1))  # a different client has its own budget
    scope_backup, scope = scope, other
    assert status() == 200
    scope = scope_backup


@pytest.mark.parametrize(
    ("spec", "expected"),
    [("30/60", (30, 60.0)), ("5/1", (5, 1.0)), ("0", (0, 0.0)), ("off", (0, 0.0)), ("10", (10, 60.0))],
)
def test_parse_rate_limit(spec, expected):
    assert parse_rate_limit(spec) == expected


def test_parse_rate_limit_rejects_bad_values():
    with pytest.raises(ValueError):
        parse_rate_limit("5/0")


def test_settings_come_from_environment(monkeypatch):
    monkeypatch.setenv("HEARING_API_RATE_LIMIT", "2/60")
    monkeypatch.setenv("HEARING_API_DOCS", "false")
    with TestClient(create_app()) as c:
        assert c.get("/docs").status_code == 404
        codes = [c.post("/api/predict", json=PAYLOAD).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


# ---- docs toggle ---------------------------------------------------------------------------------------------


def test_docs_can_be_disabled():
    with _client(docs_enabled=False) as c:
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert c.get(path).status_code == 404
        assert c.get("/api/health").status_code == 200


def test_docs_enabled_by_default_for_development():
    with _client() as c:
        assert c.get("/docs").status_code == 200
        assert c.get("/openapi.json").status_code == 200


# ---- serving the built frontend ------------------------------------------------------------------------------


@pytest.fixture
def dist(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>Hearing Assistant</title>")
    (tmp_path / "assets" / "app-abc123.js").write_text("console.log('app')")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    (tmp_path.parent / "secret.txt").write_text("outside dist")
    return tmp_path


def test_frontend_is_not_served_unless_configured():
    with _client() as c:
        assert c.get("/").status_code == 404


def test_serves_index_assets_and_spa_routes(dist):
    with _client(frontend_dist=dist) as c:
        root = c.get("/")
        assert root.status_code == 200 and "Hearing Assistant" in root.text
        assert root.headers["cache-control"] == "no-cache"
        asset = c.get("/assets/app-abc123.js")
        assert asset.status_code == 200 and "immutable" in asset.headers["cache-control"]
        assert c.get("/favicon.svg").text == "<svg/>"
        # Client-side routes reload to the app shell.
        for route in ("/audiogram", "/dataset", "/model", "/audiogram?row=69"):
            resp = c.get(route)
            assert resp.status_code == 200 and "Hearing Assistant" in resp.text


def test_api_routes_are_not_shadowed_by_the_frontend(dist):
    with _client(frontend_dist=dist) as c:
        assert c.get("/api/health").json()["status"] == "ok"
        missing = c.get("/api/does-not-exist")
        assert missing.status_code == 404
        assert missing.json()["error"]["code"] == "not_found"


def test_no_path_traversal_out_of_dist(dist):
    with _client(frontend_dist=dist) as c:
        for path in ("/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"):
            resp = c.get(path)
            assert "outside dist" not in resp.text


def test_missing_frontend_build_fails_fast(tmp_path):
    with pytest.raises(RuntimeError, match="npm run build"):
        create_app(frontend_dist=tmp_path / "missing")
