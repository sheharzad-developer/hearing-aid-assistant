"""Small, dependency-free protections for a publicly reachable API.

- BodySizeLimitMiddleware: rejects request bodies above a byte limit (413), whether or not Content-Length is sent.
- RateLimitMiddleware: per-client sliding-window limit on selected paths (429 with Retry-After).

Both answer with the API's standard error envelope. The rate limiter keeps state in process memory, so with
several worker processes each one counts separately; put a shared limiter (reverse proxy, gateway) in front of
the app for multi-process deployments. Behind a proxy, run uvicorn with --proxy-headers (and
--forwarded-allow-ips) so the client address is the real client, not the proxy.
"""

from __future__ import annotations

import json
import math
import os
import time
from collections import deque
from collections.abc import Iterable
from threading import Lock

from starlette.types import ASGIApp, Message, Receive, Scope, Send

DEFAULT_MAX_BODY_BYTES = 16 * 1024  # a prediction payload is ~300 bytes
DEFAULT_RATE_LIMIT = "30/60"  # requests / seconds, per client


def _error_response(status: int, code: str, message: str, headers: Iterable[tuple[bytes, bytes]] = ()):
    body = json.dumps({"error": {"code": code, "message": message, "details": []}}).encode()
    start: Message = {
        "type": "http.response.start",
        "status": status,
        "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()), *headers],
    }
    return start, {"type": "http.response.body", "body": body}


class BodySizeLimitMiddleware:
    def __init__(self, app: ASGIApp, max_bytes: int = DEFAULT_MAX_BODY_BYTES):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or self.max_bytes <= 0:
            await self.app(scope, receive, send)
            return

        message = f"Request body is too large (limit {self.max_bytes} bytes)."
        declared = dict(scope.get("headers", [])).get(b"content-length")
        if declared is not None and declared.isdigit() and int(declared) > self.max_bytes:
            for part in _error_response(413, "payload_too_large", message):
                await send(part)
            return

        # Also count streamed bytes, for chunked requests without (or with a false) Content-Length. Once the
        # limit is passed the app is told the client disconnected, and whatever it would answer is replaced by a
        # 413 (frameworks may turn read errors into generic 400s, so the response is swapped instead).
        received = 0
        exceeded = False
        replaced = False

        async def limited_receive() -> Message:
            nonlocal received, exceeded
            if exceeded:
                return {"type": "http.disconnect"}
            msg = await receive()
            if msg["type"] == "http.request":
                received += len(msg.get("body", b""))
                if received > self.max_bytes:
                    exceeded = True
                    return {"type": "http.disconnect"}
            return msg

        async def guarded_send(msg: Message) -> None:
            nonlocal replaced
            if not exceeded:
                await send(msg)
                return
            if msg["type"] == "http.response.start" and not replaced:
                replaced = True
                for part in _error_response(413, "payload_too_large", message):
                    await send(part)
            # Drop the app's own response once replaced.

        try:
            await self.app(scope, limited_receive, guarded_send)
        except Exception:
            if not exceeded:
                raise
        if exceeded and not replaced:
            for part in _error_response(413, "payload_too_large", message):
                await send(part)


def parse_rate_limit(spec: str) -> tuple[int, float]:
    """'30/60' -> (30 requests, 60 seconds). '0' or '' disables limiting (returns (0, 0))."""
    spec = spec.strip()
    if spec in ("", "0", "off", "none"):
        return 0, 0.0
    count, _, window = spec.partition("/")
    requests, seconds = int(count), float(window or 60)
    if requests < 0 or seconds <= 0:
        raise ValueError(f"Invalid rate limit {spec!r}; expected '<requests>/<seconds>', e.g. '30/60'.")
    return requests, seconds


class RateLimitMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        requests: int,
        window_seconds: float,
        paths: Iterable[str] = ("/api/predict",),
        clock=time.monotonic,
    ):
        self.app = app
        self.requests = requests
        self.window = window_seconds
        self.paths = frozenset(paths)
        self.clock = clock
        self.hits: dict[str, deque[float]] = {}
        self.lock = Lock()

    def _client(self, scope: Scope) -> str:
        client = scope.get("client")
        return client[0] if client else "unknown"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or self.requests <= 0
            or scope["path"] not in self.paths
            or scope["method"] == "OPTIONS"  # never block CORS preflight
        ):
            await self.app(scope, receive, send)
            return

        now = self.clock()
        key = self._client(scope)
        with self.lock:
            window = self.hits.setdefault(key, deque())
            while window and now - window[0] >= self.window:
                window.popleft()
            if len(window) >= self.requests:
                retry_after = max(1, math.ceil(self.window - (now - window[0])))
                blocked = True
            else:
                window.append(now)
                blocked = False
            # Drop idle clients so memory does not grow without bound.
            if len(self.hits) > 10_000:
                for k in [k for k, v in self.hits.items() if not v or now - v[-1] >= self.window]:
                    del self.hits[k]

        if blocked:
            start, body = _error_response(
                429,
                "rate_limited",
                f"Too many requests. Try again in {retry_after} seconds.",
                [(b"retry-after", str(retry_after).encode())],
            )
            await send(start)
            await send(body)
            return
        await self.app(scope, receive, send)


def settings_from_env() -> dict:
    return {
        "max_body_bytes": int(os.getenv("HEARING_API_MAX_BODY_BYTES", str(DEFAULT_MAX_BODY_BYTES))),
        "rate_limit": parse_rate_limit(os.getenv("HEARING_API_RATE_LIMIT", DEFAULT_RATE_LIMIT)),
        "docs_enabled": os.getenv("HEARING_API_DOCS", "true").strip().lower() not in ("0", "false", "no", "off"),
        "frontend_dist": os.getenv("HEARING_FRONTEND_DIST") or None,
    }
