"""A bounded liveness probe, never a guarantee of free-tier availability."""

import json
import os
import random
import re
import sys
import time
from collections.abc import Callable
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

DEFAULT_BACKEND_ORIGIN = "https://quick-clinic-api-u91s.onrender.com"

STATE_HEALTHY = "Healthy"
STATE_WAKING_UP = "Waking up"
STATE_RATE_LIMITED = "Rate limited"
STATE_UNHEALTHY = "Unhealthy"
STATE_DEPLOYMENT_UNAVAILABLE = "Deployment unavailable"
STATE_DATABASE_UNAVAILABLE = "Database unavailable"

RETRYABLE_STATES = (STATE_WAKING_UP, STATE_RATE_LIMITED)
SAFE_DIAGNOSTIC_HEADERS = ("retry-after", "x-render-routing", "cf-ray", "server", "content-type")
_CONTROL_CHARS = re.compile(r"[\r\n\t]+")


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, newurl):
        return None


def active_window(expires_at: str, now: datetime | None = None) -> bool:
    if str(expires_at).lower().strip() in ("always", "forever", "unlimited", "24/7", "*"):
        return True
    deadline = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
    if deadline.tzinfo is None:
        raise ValueError("KEEPALIVE_UNTIL must include a timezone")
    current = now or datetime.now(UTC)
    if (deadline - current).total_seconds() > 30 * 86400 + 60:
        raise ValueError("Keep-alive deadline must be within 30 days")
    return current < deadline


def _validate_origin(base_url: str) -> str:
    parsed = urlsplit(base_url)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or not parsed.hostname.endswith(".onrender.com")
        or parsed.username
        or parsed.password
        or parsed.port not in (None, 443)
        or parsed.query
        or parsed.fragment
        or parsed.path not in ("", "/")
    ):
        raise ValueError("Use the HTTPS Render service origin, without credentials or paths")
    return base_url.rstrip("/")


def health_url(base_url: str) -> str:
    return _validate_origin(base_url) + "/api/health"


def ready_url(base_url: str) -> str:
    return _validate_origin(base_url) + "/api/ready"


def parse_retry_after(
    headers: dict[str, str] | None, *, max_delay: float = 30.0, now: datetime | None = None
) -> float | None:
    """Parse an HTTP Retry-After header (seconds or HTTP-date), clamped to [1, max_delay]."""
    if not headers:
        return None
    raw = headers.get("retry-after") or headers.get("Retry-After")
    if raw is None:
        return None
    value = str(raw).strip()
    if not value:
        return None
    try:
        seconds = float(value)
    except ValueError:
        try:
            target = parsedate_to_datetime(value)
            if target.tzinfo is None:
                target = target.replace(tzinfo=UTC)
            current = now or datetime.now(UTC)
            seconds = (target - current).total_seconds()
        except (TypeError, ValueError, OverflowError):
            return None
    if seconds != seconds:  # NaN guard
        return None
    return max(1.0, min(seconds, max_delay))


def backoff_delay(
    attempt: int, *, base: float = 5.0, cap: float = 20.0, rng: Callable[[], float] = random.random
) -> float:
    """Equal-jitter exponential backoff matching app.core.resilience."""
    ceiling = min(cap, base * (2 ** min(4, max(0, attempt - 1))))
    return ceiling / 2 + rng() * ceiling / 2


def safe_diagnostic_headers(headers: dict[str, str] | None) -> str:
    """Format allowlisted edge/routing headers for debugging without leaking secrets."""
    if not headers:
        return ""
    lowered = {str(k).lower(): str(v) for k, v in headers.items()}
    parts: list[str] = []
    for name in SAFE_DIAGNOSTIC_HEADERS:
        raw = lowered.get(name)
        if not raw:
            continue
        cleaned = _CONTROL_CHARS.sub(" ", raw).strip()[:80]
        if cleaned:
            parts.append(f"{name}={cleaned}")
    return " ".join(parts)


def fetch_json(
    url: str, timeout: float, *, method: str = "GET", headers: dict[str, str] | None = None,
) -> tuple[int | None, dict[str, str], dict | None]:
    request = Request(url, headers={"User-Agent": "QuickClinic-Deployment/1.0", **(headers or {})}, method=method)
    try:
        with build_opener(NoRedirects).open(request, timeout=timeout) as response:
            resp_headers = {k.lower(): v for k, v in response.headers.items()}
            payload = json.loads(response.read(65536))
            return response.status, resp_headers, payload if isinstance(payload, dict) else None
    except HTTPError as exc:
        resp_headers = {k.lower(): v for k, v in (exc.headers.items() if exc.headers else [])}
        try:
            raw = exc.read(65536)
            payload = json.loads(raw) if raw else None
        except Exception:
            payload = None
        return exc.code, resp_headers, payload if isinstance(payload, dict) else None
    except (URLError, OSError, ValueError):
        return None, {}, None


def classify_probe(
    health_status: int | None,
    health_headers: dict[str, str],
    health_body: dict | None,
    ready_status: int | None,
    ready_body: dict | None,
) -> str:
    """Classify backend probe into Healthy, Waking up, Rate limited, Unhealthy, or unavailable states."""
    routing = health_headers.get("x-render-routing", "").lower()
    if health_status == 404 or routing == "no-server":
        return STATE_DEPLOYMENT_UNAVAILABLE
    if health_status == 429:
        return STATE_RATE_LIMITED
    if health_status in (None, 502, 503, 504):
        return STATE_WAKING_UP
    if (
        health_status != 200
        or not isinstance(health_body, dict)
        or health_body.get("status") != "ok"
        or health_body.get("service") != "quick-clinic-backend"
    ):
        return STATE_UNHEALTHY
    if ready_status == 429:
        return STATE_RATE_LIMITED
    if ready_status == 503 or (
        isinstance(ready_body, dict)
        and (
            ready_body.get("error") == "DATABASE_UNAVAILABLE"
            or ready_body.get("database") == "disconnected"
        )
    ):
        return STATE_DATABASE_UNAVAILABLE
    if (
        ready_status == 200
        and isinstance(ready_body, dict)
        and ready_body.get("status") == "ready"
        and ready_body.get("database") == "connected"
    ):
        return STATE_HEALTHY
    if ready_status in (None, 502, 504):
        return STATE_WAKING_UP
    return STATE_UNHEALTHY


def wait_for_backend(base_url: str, *, max_elapsed: float = 240, max_attempts: int = 16) -> str:
    """Wait for process liveness and database readiness within the same budget."""
    h_url, r_url = health_url(base_url), ready_url(base_url)
    deadline = time.monotonic() + max_elapsed
    last_state = STATE_WAKING_UP
    for attempt in range(1, max_attempts + 1):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        h_status, h_headers, h_body = fetch_json(h_url, timeout=min(20, remaining))
        remaining = deadline - time.monotonic()
        if h_status == 200 and remaining > 0:
            r_status, r_headers, r_body = fetch_json(r_url, timeout=min(15, remaining))
        else:
            r_status, r_headers, r_body = None, {}, None
        state = classify_probe(h_status, h_headers, h_body, r_status, r_body)
        last_state = state
        active_headers = r_headers if h_status == 200 else h_headers
        diag = safe_diagnostic_headers(active_headers) if state != STATE_HEALTHY else ""
        diag_suffix = f" {diag}" if diag else ""
        print(
            f"[attempt {attempt}/{max_attempts}] state={state} health={h_status} ready={r_status}{diag_suffix}",
            flush=True,
        )
        if state not in RETRYABLE_STATES:
            return state
        remaining = deadline - time.monotonic()
        if attempt == max_attempts or remaining <= 0:
            break
        if state == STATE_RATE_LIMITED:
            delay = parse_retry_after(active_headers, max_delay=30.0) or backoff_delay(
                attempt, base=8.0, cap=30.0
            )
        else:
            delay = backoff_delay(attempt, base=5.0, cap=20.0)
        time.sleep(min(delay, remaining))
    return last_state


def main() -> int:
    base_url = os.environ.get("QUICK_CLINIC_BACKEND_URL", DEFAULT_BACKEND_ORIGIN)
    deadline = os.environ.get("KEEPALIVE_UNTIL", "always")
    if not base_url:
        print("Keep-alive inactive: configure backend URL.", flush=True)
        return 0
    try:
        if not active_window(deadline):
            print("The keep-alive window has ended. No requests sent.", flush=True)
            return 0
        state = wait_for_backend(base_url)
    except ValueError:
        print("::error::Configure a valid Render HTTPS origin and keep-alive deadline.", flush=True)
        return 1
    if state == STATE_HEALTHY:
        print("Quick-Clinic backend and database are Healthy.", flush=True)
        return 0
    print(f"::error::Quick-Clinic backend probe failed with state: {state}", flush=True)
    return 1


if __name__ == "__main__":
    sys.exit(main())
