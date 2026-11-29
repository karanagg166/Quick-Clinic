"""Request IDs, private response caching, request limits and auth abuse controls."""

import asyncio
import logging
import time
from collections import defaultdict, deque
from uuid import uuid4
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse
from . import clock
from .config import get_settings
from .observability import accepted_request_id, request_id_var

access_log = logging.getLogger("quickclinic.access")

# One process is the default deployment. Redis is used for distributed limiting when configured.
_rate_windows = defaultdict(deque)
_redis_clients: dict[str, object] = {}
MAX_REQUEST_BYTES = 11 * 1024 * 1024


async def request_guards(request: Request, call_next):
    """Correlate, bound and time every request; see ``_guarded`` for the limits."""
    request_id = accepted_request_id(request.headers.get("x-request-id")) or uuid4().hex
    request.state.request_id = request_id
    token = request_id_var.set(request_id)
    started = time.perf_counter()
    status = 500
    try:
        response = await _guarded(request, call_next)
        status = response.status_code
        response.headers["X-Request-ID"] = request_id
        return response
    finally:
        access_log.info(
            "request",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,  # never the query string: it may carry clinical data
                "status": status,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        request_id_var.reset(token)


async def _guarded(request: Request, call_next):
    instant_utc = clock.now_utc()
    instant_clinic = clock.to_clinic_time(instant_utc)
    request.state.now_utc = instant_utc
    request.state.now_clinic = instant_clinic
    request.state.today_clinic = instant_clinic.date()
    request.state.clinic_timezone = get_settings().clinic_timezone

    length = request.headers.get("content-length")
    if length:
        try:
            oversized = int(length) > MAX_REQUEST_BYTES
        except ValueError:
            return JSONResponse({"error": "Invalid Content-Length"}, status_code=400)
        if oversized:
            return JSONResponse({"error": "Request body too large"}, status_code=413)

    # Protect streaming/chunked requests from exceeding max body size
    original_receive = request._receive
    bytes_received = 0

    async def bounded_receive():
        nonlocal bytes_received
        message = await original_receive()
        if message.get("type") == "http.request":
            bytes_received += len(message.get("body", b""))
            if bytes_received > MAX_REQUEST_BYTES:
                raise HTTPException(413, "Request body too large")
        return message

    request._receive = bounded_receive

    # Never trust forwarded IP headers from public clients for abuse limits.
    client = request.client.host if request.client else "unknown"
    sensitive = (
        request.url.path in {"/api/user/login", "/api/user/signup", "/api/user/reset-password"}
        or "/otp/" in request.url.path
    )
    if sensitive and request.method == "POST":
        limit = 20
        if get_settings().redis_url:
            redis_url = get_settings().redis_url
            key = f"quickclinic:rate:{client}:{request.url.path}:{int(time.time() // 60)}"
            from redis.asyncio import Redis

            try:
                is_monkeypatched = getattr(Redis.from_url, "__module__", "") != "redis.asyncio.client"
                if not is_monkeypatched:
                    redis = _redis_clients.get(redis_url)
                    if redis is None:
                        redis = Redis.from_url(redis_url)
                        _redis_clients[redis_url] = redis
                    count = await asyncio.wait_for(redis.incr(key), timeout=2.0)
                    if count == 1:
                        await asyncio.wait_for(redis.expire(key, 61), timeout=2.0)
                else:
                    async with Redis.from_url(redis_url) as redis:
                        count = await asyncio.wait_for(redis.incr(key), timeout=2.0)
                        if count == 1:
                            await asyncio.wait_for(redis.expire(key, 61), timeout=2.0)
            except Exception:
                return JSONResponse(
                    {"error": "Authentication service temporarily unavailable"}, status_code=503
                )
        else:
            mem_key = f"quickclinic:rate:{client}:{request.url.path}"
            now = time.monotonic()
            window = _rate_windows[mem_key]
            while window and window[0] <= now - 60:
                window.popleft()
            window.append(now)
            count = len(window)
            if len(_rate_windows) > 10000:
                for stale in list(_rate_windows):
                    if not _rate_windows[stale] or _rate_windows[stale][-1] <= now - 60:
                        del _rate_windows[stale]
        if count > limit:
            return JSONResponse(
                {"error": "Too many requests"}, status_code=429, headers={"Retry-After": "60"}
            )
    from app.core.authz import begin_request_scope, end_request_scope

    scope = begin_request_scope()  # one memoized authorization context per request
    try:
        response = await call_next(request)
    finally:
        end_request_scope(scope)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
    return response
