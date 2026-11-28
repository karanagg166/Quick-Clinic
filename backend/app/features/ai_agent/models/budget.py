"""Process-local free-tier admission and provider health."""

import asyncio
from collections import OrderedDict, deque
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from time import monotonic
from typing import TypeVar

import httpx

from app.core.config import Settings

T = TypeVar("T")


class CloudUnavailable(RuntimeError):
    """The cloud operation did not return a usable result."""


class _Bucket:
    def __init__(self, capacity: int, interval: int, now: float):
        self.capacity = capacity
        self.interval = interval
        self.remaining = float(capacity)
        self.updated = now

    def refill(self, now: float) -> None:
        self.remaining = min(self.capacity, self.remaining + (now - self.updated) * self.capacity / self.interval)
        self.updated = now


class _Quota:
    def __init__(self, limits: tuple[int, int, int, int], now: float):
        self.requests = _Bucket(limits[0], 60, now)
        self.tokens = _Bucket(limits[2], 60, now)
        self.daily_requests = limits[1]
        self.daily_tokens = limits[3]
        # Combine requests within one second. Daily limits use a sliding window.
        self.spent: deque[tuple[int, int, int]] = deque()
        self.requests_today = 0
        self.tokens_today = 0

    def reserve(self, tokens: int, now: float) -> None:
        second = int(now)
        while self.spent and self.spent[0][0] <= second - 86400:
            _, requests, previous_tokens = self.spent.popleft()
            self.requests_today -= requests
            self.tokens_today -= previous_tokens
        self.requests.refill(now)
        self.tokens.refill(now)
        if (
            self.requests.remaining < 1 or self.tokens.remaining < tokens
            or self.requests_today >= self.daily_requests or self.tokens_today + tokens > self.daily_tokens
        ):
            raise CloudUnavailable("Local provider budget exhausted")
        self.requests.remaining -= 1
        self.tokens.remaining -= tokens
        self.requests_today += 1
        self.tokens_today += tokens
        if self.spent and self.spent[-1][0] == second:
            _, requests, previous_tokens = self.spent.pop()
            self.spent.append((second, requests + 1, previous_tokens + tokens))
        else:
            self.spent.append((second, 1, tokens))


def _retry_after(headers: httpx.Headers | None) -> float:
    value = headers.get("Retry-After") if headers else None
    if value is None:
        return 0
    try:
        return max(0, int(value))
    except ValueError:
        try:
            return max(0, (parsedate_to_datetime(value) - datetime.now(UTC)).total_seconds())
        except (ValueError, TypeError, OverflowError):
            return 0


class CloudBudget:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._lock = asyncio.Lock()
        self._quotas: OrderedDict[tuple[str, str], _Quota] = OrderedDict()
        self._failures: dict[str, int] = {}
        self._blocked_until: dict[str, float] = {}
        self._rate_limited_until: dict[tuple[str, str], float] = {}

    async def run(
        self,
        provider: str,
        model: str,
        limits: tuple[int, int, int, int],
        tokens: int,
        timeout: float,
        operation: Callable[[], Awaitable[T]],
    ) -> T:
        key = (provider, model)
        async with self._lock:
            now = monotonic()
            if now < max(self._blocked_until.get(provider, 0), self._rate_limited_until.get(key, 0)):
                raise CloudUnavailable("Provider is temporarily unavailable")
            quota = self._quotas.get(key)
            if quota is None:
                quota = self._quotas[key] = _Quota(limits, now)
            quota.reserve(tokens, now)
        try:
            async with asyncio.timeout(timeout):
                value = await operation()
        except (TimeoutError, httpx.HTTPError) as exc:
            response = getattr(exc, "response", None)
            status = getattr(response, "status_code", None)
            async with self._lock:
                now = monotonic()
                delay = _retry_after(response.headers if response is not None else None)
                if delay:
                    self._rate_limited_until[key] = now + delay
                if status is None or status == 429 or 500 <= status < 600:
                    self._failures[provider] = self._failures.get(provider, 0) + 1
                    if self._failures[provider] >= self.settings.ai_breaker_failures:
                        self._blocked_until[provider] = now + self.settings.ai_breaker_seconds
                        self._failures[provider] = 0
                else:
                    self._failures[provider] = 0
            raise CloudUnavailable("Cloud request failed") from None
        async with self._lock:
            self._failures[provider] = 0
        return value
