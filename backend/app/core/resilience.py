"""Outbound-call resilience: bulkheads, bounded retries with jitter, and backoff.

Every outbound dependency (Razorpay, Supabase Storage, Resend, OpenRouteService)
already has a per-request timeout. This module adds:

* ``bulkhead(name)``: a per-dependency concurrency cap. A slow provider can tie
  up at most ``limit`` in-flight calls; further callers wait ``acquire_timeout``
  seconds and then fail fast with ``DependencyUnavailable`` (HTTP 503) instead
  of exhausting the event loop, the DB pool (callers often hold a connection) or
  the provider's free-tier quota.
* ``retry_idempotent``: retries only calls that are safe to repeat (GET/HEAD/
  DELETE-by-key), only on transport errors and 429/502/503/504, with capped
  exponential backoff and jitter so synchronized clients do not stampede.
"""

from __future__ import annotations

import asyncio
import logging
import random
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from typing import TypeVar

import httpx

from .errors import DependencyUnavailable

logger = logging.getLogger(__name__)
T = TypeVar("T")

RETRYABLE_STATUS = frozenset({429, 502, 503, 504})
IDEMPOTENT_METHODS = frozenset({"GET", "HEAD", "OPTIONS", "DELETE"})
BULKHEAD_LIMITS = {"razorpay": 8, "supabase": 8, "resend": 4, "openrouteservice": 4}


def backoff_delay(attempt: int, *, base: float, cap: float, rng: Callable[[], float] = random.random) -> float:
    """"Equal jitter" backoff: half deterministic (never ~0), half random (decorrelated)."""
    ceiling = min(cap, base * (2 ** max(0, attempt - 1)))
    return ceiling / 2 + rng() * ceiling / 2


class Bulkhead:
    def __init__(self, name: str, limit: int, acquire_timeout: float = 2.0):
        self.name, self.limit, self.acquire_timeout = name, limit, acquire_timeout
        self._semaphore = asyncio.Semaphore(limit)
        self.in_flight = 0
        self.rejected = 0

    @asynccontextmanager
    async def slot(self):
        try:
            await asyncio.wait_for(self._semaphore.acquire(), timeout=self.acquire_timeout)
        except TimeoutError:
            self.rejected += 1
            logger.warning("Bulkhead %s saturated (%d in flight)", self.name, self.in_flight)
            raise DependencyUnavailable(f"{self.name} is busy; retry shortly") from None
        self.in_flight += 1
        try:
            yield
        finally:
            self.in_flight -= 1
            self._semaphore.release()


_bulkheads: dict[tuple[str, int], Bulkhead] = {}


def bulkhead(name: str) -> Bulkhead:
    """Per-dependency bulkhead, scoped to the running event loop (one per worker)."""
    key = (name, id(asyncio.get_running_loop()))
    if key not in _bulkheads:
        if len(_bulkheads) > 64:  # test runners create many short-lived loops
            _bulkheads.clear()
        _bulkheads[key] = Bulkhead(name, BULKHEAD_LIMITS.get(name, 4))
    return _bulkheads[key]


def _retryable(exc: BaseException) -> bool:
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in RETRYABLE_STATUS
    return isinstance(exc, httpx.TransportError)


async def retry_idempotent(
    call: Callable[[], Awaitable[T]],
    *,
    method: str,
    attempts: int = 3,
    base: float = 0.2,
    cap: float = 2.0,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    retry_if: Callable[[BaseException], bool] = _retryable,
) -> T:
    """Run ``call``; retry idempotent methods on transient failures only."""
    if method.upper() not in IDEMPOTENT_METHODS:
        return await call()
    for attempt in range(1, attempts + 1):
        try:
            return await call()
        except Exception as exc:
            if attempt == attempts or not retry_if(exc):
                raise
            delay = backoff_delay(attempt, base=base, cap=cap)
            logger.info("Retrying idempotent %s after %s (attempt %d, %.2fs)", method, type(exc).__name__,
                        attempt, delay)
            await sleep(delay)
    raise AssertionError("unreachable")  # pragma: no cover
