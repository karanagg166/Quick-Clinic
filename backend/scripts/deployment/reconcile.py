"""Run one scheduled reconciliation against a ready Quick-Clinic backend."""

import os

from .keep_alive import DEFAULT_BACKEND_ORIGIN, STATE_HEALTHY, fetch_json, health_url, wait_for_backend


def main() -> int:
    secret = os.environ.get("CRON_SECRET", "")
    origin = os.environ.get("QUICK_CLINIC_BACKEND_URL", DEFAULT_BACKEND_ORIGIN)
    if not secret.strip():
        print("::error::CRON_SECRET is required for reconciliation.")
        return 1
    try:
        endpoint = health_url(origin).removesuffix("/api/health") + "/api/cron/reconcile-payments"
        state = wait_for_backend(origin)
    except ValueError:
        print("::error::Use the HTTPS Render origin for QUICK_CLINIC_BACKEND_URL.")
        return 1
    if state != STATE_HEALTHY:
        print(f"::error::Reconciliation did not start because backend readiness is {state}.")
        return 1

    # A timeout can occur after work started. The next scheduled run uses the
    # backend's persisted leases and recovery state.
    status, _, body = fetch_json(endpoint, 60, method="POST", headers={"Authorization": f"Bearer {secret}"})
    if status == 409 and body and body.get("skipped") is True:
        print("Reconciliation already running. This invocation was skipped.")
        return 0
    if status != 200:
        print(f"::error::Reconciliation response failed with HTTP {status or 'unavailable'}.")
        return 1
    if body is None or body.get("ok") is not True:
        print("::error::Reconciliation did not confirm a healthy result.")
        return 1
    if body.get("budgetExceeded") is True:
        print("::warning::Reconciliation exhausted its work budget; remaining work is eligible next run.")
    print("Reconciliation completed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
