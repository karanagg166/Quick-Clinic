"""Per-principal AI turn admission so one account cannot drain the shared free-tier budget."""

from collections import deque
from time import monotonic

from fastapi import HTTPException

from app.core.config import get_settings

_WINDOWS: dict[str, tuple[deque[float], deque[float]]] = {}
_MAX_TRACKED = 10_000


def reset_turn_limits() -> None:
    _WINDOWS.clear()


def admit_turn(user_id: str, *, now: float | None = None) -> None:
    """Admit one assistant turn for the user or raise HTTP 429.

    The check is synchronous (no await between read and write), so it is atomic
    within the event loop. Limits are per process, matching the provider budget.
    """
    settings = get_settings()
    current = monotonic() if now is None else now
    if user_id not in _WINDOWS and len(_WINDOWS) >= _MAX_TRACKED:
        # Drop the stalest principal rather than growing without bound.
        stale = min(_WINDOWS, key=lambda key: _WINDOWS[key][1][-1] if _WINDOWS[key][1] else 0.0)
        _WINDOWS.pop(stale, None)
    minute, day = _WINDOWS.setdefault(user_id, (deque(), deque()))
    for window, span in ((minute, 60.0), (day, 86_400.0)):
        while window and window[0] <= current - span:
            window.popleft()
    if len(minute) >= settings.ai_user_turns_per_minute:
        retry = max(1, int(60 - (current - minute[0])))
        raise HTTPException(429, "Too many assistant requests. Please wait and try again.",
                            headers={"Retry-After": str(retry)})
    if len(day) >= settings.ai_user_turns_per_day:
        raise HTTPException(429, "Daily assistant limit reached. Please use the dashboard.",
                            headers={"Retry-After": "3600"})
    minute.append(current)
    day.append(current)
