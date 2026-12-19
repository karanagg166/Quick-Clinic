"""Scheduled reconciliation sends one mutation after backend readiness."""

import pytest

from scripts.deployment import keep_alive, reconcile


@pytest.fixture
def origin(monkeypatch):
    origin = "https://quick-clinic-test.onrender.com"
    monkeypatch.setenv("QUICK_CLINIC_BACKEND_URL", origin)
    monkeypatch.setenv("CRON_SECRET", "qc-test-cron-secret")
    return origin


def test_reconciliation_waits_through_cold_start(origin, monkeypatch):
    responses = [(503, {}, None)] * 4 + [
        (200, {}, {"status": "ok", "service": "quick-clinic-backend"}),
        (200, {}, {"status": "ready", "database": "connected"}),
    ]
    calls = []

    def probe(url, timeout):
        calls.append(("GET", url))
        return responses.pop(0)

    def reconcile_once(url, timeout, *, method, headers):
        assert headers == {"Authorization": "Bearer qc-test-cron-secret"}
        assert timeout == 60
        calls.append((method, url))
        return 200, {}, {"ok": True}

    monkeypatch.setattr(keep_alive.time, "sleep", lambda _: None)
    monkeypatch.setattr(keep_alive, "fetch_json", probe)
    monkeypatch.setattr(reconcile, "fetch_json", reconcile_once)

    assert reconcile.main() == 0
    assert calls == (
        [("GET", origin + "/api/health")] * 5
        + [("GET", origin + "/api/ready"), ("POST", origin + "/api/cron/reconcile-payments")]
    )


def test_reconciliation_retries_429_during_health_probe_and_posts_once(origin, monkeypatch):
    responses = [
        (429, {"retry-after": "2"}, None),
        (200, {}, {"status": "ok", "service": "quick-clinic-backend"}),
        (200, {}, {"status": "ready", "database": "connected"}),
    ]
    calls = []

    def probe(url, timeout):
        calls.append(("GET", url))
        return responses.pop(0)

    def reconcile_once(url, timeout, *, method, headers):
        calls.append((method, url))
        return 200, {}, {"ok": True}

    monkeypatch.setattr(keep_alive.time, "sleep", lambda _: None)
    monkeypatch.setattr(keep_alive, "fetch_json", probe)
    monkeypatch.setattr(reconcile, "fetch_json", reconcile_once)

    assert reconcile.main() == 0
    assert calls == [
        ("GET", origin + "/api/health"),
        ("GET", origin + "/api/health"),
        ("GET", origin + "/api/ready"),
        ("POST", origin + "/api/cron/reconcile-payments"),
    ]


@pytest.mark.parametrize(
    "state",
    [
        keep_alive.STATE_DATABASE_UNAVAILABLE,
        keep_alive.STATE_DEPLOYMENT_UNAVAILABLE,
        keep_alive.STATE_RATE_LIMITED,
    ],
)
def test_readiness_failure_prevents_reconciliation(origin, state, monkeypatch):
    monkeypatch.setattr(reconcile, "wait_for_backend", lambda _: state)
    monkeypatch.setattr(reconcile, "fetch_json", lambda *a, **kw: pytest.fail("unexpected request"))
    assert reconcile.main() == 1


def test_unsafe_destination_prevents_all_requests(origin, monkeypatch):
    monkeypatch.setenv("QUICK_CLINIC_BACKEND_URL", "https://quick-clinic-test.onrender.com.example.test")
    monkeypatch.setattr(reconcile, "wait_for_backend", lambda _: pytest.fail("unexpected readiness check"))
    assert reconcile.main() == 1


@pytest.mark.parametrize(("status", "body", "expected"), [
    (None, None, 1),
    (429, {"error": "Too many requests"}, 1),
    (504, None, 1),
    (401, {"error": "synthetic private detail"}, 1),
    (409, {"skipped": True}, 0),
    (409, {"skipped": False}, 1),
    (200, {"ok": False}, 1),
    (200, {"ok": True, "budgetExceeded": True}, 0),
])
def test_response_classification_never_replays_post_or_logs_payload(origin, status, body, expected, monkeypatch, capsys):
    monkeypatch.setattr(reconcile, "wait_for_backend", lambda _: keep_alive.STATE_HEALTHY)
    calls = []

    def request(*args, **kwargs):
        calls.append(kwargs["method"])
        return status, {}, body

    monkeypatch.setattr(reconcile, "fetch_json", request)
    assert reconcile.main() == expected
    assert calls == ["POST"]
    output = capsys.readouterr().out
    assert "synthetic private detail" not in output and "qc-test-cron-secret" not in output
