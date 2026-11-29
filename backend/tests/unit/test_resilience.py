"""Bulkheads, jittered backoff and idempotent-only retries for outbound calls."""

import asyncio

import httpx
import pytest
from fastapi import HTTPException

from app.core.config import get_settings
from app.core.errors import DependencyUnavailable
from app.core.resilience import Bulkhead, backoff_delay, retry_idempotent


def test_backoff_is_exponential_capped_and_never_zero():
    assert backoff_delay(1, base=2, cap=300, rng=lambda: 0.0) == 1.0
    assert backoff_delay(1, base=2, cap=300, rng=lambda: 1.0) == 2.0
    assert backoff_delay(4, base=2, cap=300, rng=lambda: 0.0) == 8.0
    assert backoff_delay(30, base=2, cap=300, rng=lambda: 1.0) == 300.0


async def test_bulkhead_caps_concurrency_and_fails_fast_when_saturated():
    head = Bulkhead("test", limit=2, acquire_timeout=0.05)
    release = asyncio.Event()
    peak = 0

    async def hold():
        nonlocal peak
        async with head.slot():
            peak = max(peak, head.in_flight)
            await release.wait()

    holders = [asyncio.create_task(hold()) for _ in range(2)]
    await asyncio.sleep(0.01)
    with pytest.raises(DependencyUnavailable) as exc:
        async with head.slot():
            pass
    assert exc.value.status_code == 503 and exc.value.detail["code"] == "DEPENDENCY_UNAVAILABLE"
    release.set()
    await asyncio.gather(*holders)
    assert peak == 2 and head.rejected == 1 and head.in_flight == 0


def status_error(code):
    request = httpx.Request("GET", "https://provider.test")
    return httpx.HTTPStatusError("x", request=request, response=httpx.Response(code, request=request))


async def no_sleep(_):
    return None


@pytest.mark.parametrize("failure", [httpx.ConnectError("down"), status_error(503), status_error(429)])
async def test_idempotent_reads_retry_transient_failures(failure):
    calls = []

    async def call():
        calls.append(1)
        if len(calls) < 3:
            raise failure
        return "ok"

    assert await retry_idempotent(call, method="GET", sleep=no_sleep) == "ok"
    assert len(calls) == 3


@pytest.mark.parametrize("method, failure", [("POST", httpx.ConnectError("down")), ("GET", status_error(400))])
async def test_writes_and_permanent_failures_are_never_retried(method, failure):
    calls = []

    async def call():
        calls.append(1)
        raise failure

    with pytest.raises(type(failure)):
        await retry_idempotent(call, method=method, sleep=no_sleep)
    assert len(calls) == 1


async def test_razorpay_lookup_retries_but_order_creation_does_not(monkeypatch):
    from app.features.payments import gateway

    monkeypatch.setattr(get_settings(), "razorpay_key_id", "test-key")
    monkeypatch.setattr(get_settings(), "razorpay_key_secret", "test-secret")
    monkeypatch.setattr("app.core.resilience.backoff_delay", lambda *a, **k: 0)
    seen = []

    def handler(request):
        seen.append(request.method)
        if len([m for m in seen if m == request.method]) == 1:
            return httpx.Response(503, json={})
        return httpx.Response(200, json={"id": "pay_1"})

    real = httpx.AsyncClient
    monkeypatch.setattr(gateway.httpx, "AsyncClient",
                        lambda **kw: real(**kw, transport=httpx.MockTransport(handler)))
    assert await gateway.provider("GET", "payments/pay_1") == {"id": "pay_1"}
    with pytest.raises(httpx.HTTPStatusError):
        await gateway.provider("POST", "orders", payload={"amount": 100})
    assert seen == ["GET", "GET", "POST"]


async def test_storage_download_retries_transient_errors_without_leaking_details(monkeypatch):
    from app.infrastructure import object_storage

    monkeypatch.setattr(get_settings(), "supabase_url", "https://project-ref.supabase.co")
    monkeypatch.setattr(get_settings(), "supabase_secret_key", "sb_secret_test")
    monkeypatch.setattr("app.core.resilience.backoff_delay", lambda *a, **k: 0)
    responses = iter([httpx.Response(502, text="secret detail"), httpx.Response(200, content=b"pdf")])
    real = httpx.AsyncClient
    monkeypatch.setattr(object_storage.httpx, "AsyncClient",
                        lambda **kw: real(**kw, transport=httpx.MockTransport(lambda r: next(responses))))
    assert await object_storage.download_object("bucket", "a/b.pdf") == b"pdf"
    monkeypatch.setattr(object_storage.httpx, "AsyncClient", lambda **kw: real(
        **kw, transport=httpx.MockTransport(lambda r: httpx.Response(500, text="secret detail"))))
    with pytest.raises(HTTPException) as exc:
        await object_storage.download_object("bucket", "a/b.pdf")
    assert exc.value.status_code == 502 and "secret" not in str(exc.value.detail)
