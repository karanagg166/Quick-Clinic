"""Process-local memo for hosted results on application-owned text.

Only text that already passed ``assert_egress_allowed`` reaches the hosted providers, and
that text is developer-authored (canonical public questions, routing prototypes, synthetic
fixtures): identical for every user, never patient data. Prompt Guard scores and
embeddings of such text are deterministic, so recomputing them per request only burns the
free-tier quota (Gemini embeddings allow a handful of requests per minute). Concurrent
misses for the same key share one upstream call.
"""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from collections.abc import Awaitable, Callable, Hashable
from functools import lru_cache
from time import monotonic
from typing import Any, TypeVar

from app.core.config import get_settings

T = TypeVar("T")


class CanonicalMemo:
    def __init__(self, ttl: float, *, maxsize: int = 256, clock: Callable[[], float] = monotonic):
        self.ttl = ttl
        self.maxsize = maxsize
        self.clock = clock
        self.hits = 0
        self.misses = 0
        self._values: OrderedDict[Hashable, tuple[float, Any]] = OrderedDict()
        self._inflight: dict[Hashable, asyncio.Future[Any]] = {}

    def _fresh(self, key: Hashable) -> tuple[bool, Any]:
        entry = self._values.get(key)
        if entry is None or self.clock() >= entry[0]:
            self._values.pop(key, None)
            return False, None
        self._values.move_to_end(key)
        return True, entry[1]

    async def get_or_compute(self, key: Hashable, compute: Callable[[], Awaitable[T]]) -> T:
        if self.ttl <= 0:
            return await compute()
        found, value = self._fresh(key)
        if found:
            self.hits += 1
            return value
        pending = self._inflight.get(key)
        if pending is not None:
            self.hits += 1
            try:
                return await asyncio.shield(pending)
            except asyncio.CancelledError:
                if pending.cancelled():
                    # The owning caller was cancelled (e.g. a discarded speculative call),
                    # not this one: compute it ourselves.
                    return await self.get_or_compute(key, compute)
                raise
        self.misses += 1
        future: asyncio.Future[Any] = asyncio.get_running_loop().create_future()
        self._inflight[key] = future
        try:
            value = await compute()
        except asyncio.CancelledError:
            future.cancel()
            raise
        except BaseException as exc:
            # Failures are never memoized; waiters see the same error and the next call retries.
            future.set_exception(exc)
            future.exception()  # mark retrieved so an unawaited future does not warn
            raise
        else:
            future.set_result(value)
            self._values[key] = (self.clock() + self.ttl, value)
            while len(self._values) > self.maxsize:
                self._values.popitem(last=False)
            return value
        finally:
            self._inflight.pop(key, None)


@lru_cache(maxsize=1)
def canonical_memo() -> CanonicalMemo:
    return CanonicalMemo(get_settings().ai_canonical_memo_ttl)
