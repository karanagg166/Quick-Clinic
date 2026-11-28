"""Fault-injectable mock domain boundary for offline evaluations."""

from collections.abc import Awaitable, Callable

FAULTS = ("transient", "permanent", "empty", "malformed")


async def recover(operation: Callable[[], Awaitable[dict | None]]) -> tuple[dict | None, int]:
    for attempt in range(1, 3):
        try:
            result = await operation()
        except (OSError, TimeoutError):
            continue
        if not isinstance(result, dict) or not isinstance(result.get("value"), str):
            return None, attempt
        return result, attempt
    return None, 2
