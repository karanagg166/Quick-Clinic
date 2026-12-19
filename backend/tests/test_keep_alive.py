"""A health monitor expires after 30 days, retries edge 429/503s, and targets Render HTTPS only."""

import importlib.util
import re
from datetime import UTC, datetime, timedelta
from email.utils import format_datetime
from pathlib import Path
import pytest

spec = importlib.util.spec_from_file_location(
    "keep_alive", Path(__file__).parents[1] / "scripts/deployment/keep_alive.py"
)
monitor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(monitor)

WORKFLOWS_DIR = Path(__file__).parents[2] / ".github/workflows"


def test_keep_alive_stops_after_deadline_and_rejects_long_extensions():
    now = datetime.now(UTC)
    assert monitor.active_window((now + timedelta(days=30)).isoformat(), now)
    assert not monitor.active_window((now - timedelta(seconds=1)).isoformat(), now)
    with pytest.raises(ValueError):
        monitor.active_window((now + timedelta(days=31)).isoformat(), now)
    with pytest.raises(ValueError):
        monitor.active_window("2026-12-10T00:00:00", now)


def test_keep_alive_rejects_arbitrary_destinations_and_embedded_credentials():
    assert (
        monitor.health_url("https://quick-clinic-api.onrender.com")
        == "https://quick-clinic-api.onrender.com/api/health"
    )
    for target in (
        "http://quick-clinic-api.onrender.com",
        "https://example.com",
        "https://user@x.onrender.com",
        "https://x.onrender.com/other",
        "https://x.onrender.com?token=secret",
    ):
        with pytest.raises(ValueError):
            monitor.health_url(target)


def test_keep_alive_classifies_all_states():
    assert (
        monitor.classify_probe(
            200,
            {},
            {"status": "ok", "service": "quick-clinic-backend"},
            200,
            {"status": "ready", "database": "connected"},
        )
        == monitor.STATE_HEALTHY
    )
    assert (
        monitor.classify_probe(
            404,
            {"x-render-routing": "no-server"},
            None,
            None,
            None,
        )
        == monitor.STATE_DEPLOYMENT_UNAVAILABLE
    )
    assert monitor.classify_probe(429, {"retry-after": "5"}, None, None, None) == monitor.STATE_RATE_LIMITED
    assert (
        monitor.classify_probe(
            200,
            {},
            {"status": "ok", "service": "quick-clinic-backend"},
            429,
            None,
        )
        == monitor.STATE_RATE_LIMITED
    )
    assert monitor.classify_probe(503, {}, None, None, None) == monitor.STATE_WAKING_UP
    assert monitor.classify_probe(None, {}, None, None, None) == monitor.STATE_WAKING_UP
    assert (
        monitor.classify_probe(
            200,
            {},
            {"status": "ok", "service": "quick-clinic-backend"},
            503,
            {"status": "unready", "database": "disconnected", "error": "DATABASE_UNAVAILABLE"},
        )
        == monitor.STATE_DATABASE_UNAVAILABLE
    )
    assert (
        monitor.classify_probe(
            500,
            {},
            {"status": "error"},
            None,
            None,
        )
        == monitor.STATE_UNHEALTHY
    )


def test_parse_retry_after_handles_seconds_http_dates_and_bounds():
    now = datetime(2026, 12, 20, 0, 0, 0, tzinfo=UTC)
    assert monitor.parse_retry_after({"retry-after": "7"}, now=now) == 7.0
    assert monitor.parse_retry_after({"Retry-After": "0"}, now=now) == 1.0
    assert monitor.parse_retry_after({"retry-after": "-5"}, now=now) == 1.0
    assert monitor.parse_retry_after({"retry-after": "999"}, max_delay=30.0, now=now) == 30.0
    future_date = format_datetime(now + timedelta(seconds=12), usegmt=True)
    assert monitor.parse_retry_after({"retry-after": future_date}, now=now) == pytest.approx(12.0, abs=1.0)
    assert monitor.parse_retry_after({"retry-after": "not-a-delay"}, now=now) is None
    assert monitor.parse_retry_after({"retry-after": "nan"}, now=now) is None
    assert monitor.parse_retry_after({}, now=now) is None


def test_safe_diagnostic_headers_filters_sensitive_values():
    output = monitor.safe_diagnostic_headers(
        {
            "retry-after": "5",
            "x-render-routing": "hibernate-wake",
            "cf-ray": "abc123-SIN",
            "server": "cloudflare",
            "content-type": "text/plain\r\ninjected",
            "authorization": "Bearer super-secret",
            "set-cookie": "session=private-cookie",
        }
    )
    assert "retry-after=5" in output
    assert "x-render-routing=hibernate-wake" in output
    assert "cf-ray=abc123-SIN" in output
    assert "server=cloudflare" in output
    assert "content-type=text/plain injected" in output
    assert "super-secret" not in output
    assert "private-cookie" not in output
    assert "\r" not in output and "\n" not in output


def test_keep_alive_main_fails_on_404_and_recovers_from_cold_start(monkeypatch):
    monkeypatch.setenv("QUICK_CLINIC_BACKEND_URL", "https://quick-clinic-api.onrender.com")
    monkeypatch.setenv("KEEPALIVE_UNTIL", "always")
    monkeypatch.setattr(monitor.time, "sleep", lambda _secs: None)

    calls: list[str] = []

    def fail_404(url: str, timeout: int = 30):
        calls.append(url)
        return 404, {"x-render-routing": "no-server"}, None

    monkeypatch.setattr(monitor, "fetch_json", fail_404)
    assert monitor.main() == 1
    assert len(calls) == 1  # Does not retry 404 deployment unavailable

    calls.clear()
    responses = [
        (503, {}, None),
        (200, {}, {"status": "ok", "service": "quick-clinic-backend"}),
        (200, {}, {"status": "ready", "database": "connected"}),
    ]

    def cold_start_then_ready(url: str, timeout: int = 30):
        calls.append(url)
        return responses.pop(0)

    monkeypatch.setattr(monitor, "fetch_json", cold_start_then_ready)
    assert monitor.main() == 0
    assert len(calls) == 3


def test_keep_alive_retries_transient_429_on_health_and_ready_respecting_retry_after(monkeypatch):
    monkeypatch.setenv("QUICK_CLINIC_BACKEND_URL", "https://quick-clinic-api-u91s.onrender.com")
    monkeypatch.setenv("KEEPALIVE_UNTIL", "always")
    sleeps: list[float] = []
    monkeypatch.setattr(monitor.time, "sleep", sleeps.append)

    responses = [
        (429, {"retry-after": "6", "cf-ray": "ray-1"}, None),
        (200, {}, {"status": "ok", "service": "quick-clinic-backend"}),
        (429, {"retry-after": "4"}, None),
        (200, {}, {"status": "ok", "service": "quick-clinic-backend"}),
        (200, {}, {"status": "ready", "database": "connected"}),
    ]
    calls: list[str] = []

    def throttled_then_healthy(url: str, timeout: int = 30):
        calls.append(url)
        return responses.pop(0)

    monkeypatch.setattr(monitor, "fetch_json", throttled_then_healthy)
    assert monitor.main() == 0
    assert len(calls) == 5
    assert sleeps == [6.0, 4.0]


def test_keep_alive_persistent_429_reports_rate_limited_with_safe_headers(monkeypatch, capsys):
    monkeypatch.setenv("QUICK_CLINIC_BACKEND_URL", "https://quick-clinic-api-u91s.onrender.com")
    monkeypatch.setenv("KEEPALIVE_UNTIL", "always")
    monkeypatch.setattr(monitor.time, "sleep", lambda _secs: None)

    calls: list[str] = []

    def always_429(url: str, timeout: int = 30):
        calls.append(url)
        return 429, {"retry-after": "3", "server": "cloudflare", "set-cookie": "secret=nope"}, None

    monkeypatch.setattr(monitor, "fetch_json", always_429)
    assert monitor.main() == 1
    assert len(calls) == 16  # Full bounded retry budget
    output = capsys.readouterr().out
    assert "state=Rate limited" in output
    assert "retry-after=3" in output
    assert "server=cloudflare" in output
    assert "secret=nope" not in output


def test_keep_alive_main_recovers_after_extended_render_cold_boot(monkeypatch):
    monkeypatch.setenv("QUICK_CLINIC_BACKEND_URL", "https://quick-clinic-api-u91s.onrender.com")
    monkeypatch.setenv("KEEPALIVE_UNTIL", "always")
    monkeypatch.setattr(monitor.time, "sleep", lambda _secs: None)

    calls: list[str] = []
    # 10 consecutive 503 waking responses (beyond the old 8-attempt cap) then healthy + ready
    responses = [(503, {}, None)] * 10 + [
        (200, {}, {"status": "ok", "service": "quick-clinic-backend"}),
        (200, {}, {"status": "ready", "database": "connected"}),
    ]

    def slow_wake(url: str, timeout: int = 30):
        calls.append(url)
        return responses.pop(0)

    monkeypatch.setattr(monitor, "fetch_json", slow_wake)
    assert monitor.main() == 0
    assert len(calls) == 12


def test_keep_alive_fails_fast_on_500_without_retrying(monkeypatch):
    monkeypatch.setenv("QUICK_CLINIC_BACKEND_URL", "https://quick-clinic-api-u91s.onrender.com")
    monkeypatch.setenv("KEEPALIVE_UNTIL", "always")
    monkeypatch.setattr(monitor.time, "sleep", lambda _secs: None)

    calls: list[str] = []

    def fail_500(url: str, timeout: int = 30):
        calls.append(url)
        return 500, {}, {"status": "error"}

    monkeypatch.setattr(monitor, "fetch_json", fail_500)
    assert monitor.main() == 1
    assert len(calls) == 1


def test_scheduled_workflows_do_not_duplicate_or_collide_on_crons():
    keep_alive_wf = (WORKFLOWS_DIR / "keep-alive.yml").read_text(encoding="utf-8")
    reconcile_wf = (WORKFLOWS_DIR / "reconcile.yml").read_text(encoding="utf-8")
    keep_alive_crons = re.findall(r"cron:\s*['\"]([^'\"]+)['\"]", keep_alive_wf)
    reconcile_crons = re.findall(r"cron:\s*['\"]([^'\"]+)['\"]", reconcile_wf)
    assert len(keep_alive_crons) == 1
    assert len(reconcile_crons) == 1
    assert keep_alive_crons[0] != reconcile_crons[0]
    assert "*/10 * * * *" not in keep_alive_crons
    assert "*/10 * * * *" not in reconcile_crons
