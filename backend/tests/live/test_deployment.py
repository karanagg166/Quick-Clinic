"""Explicitly opt-in GET/OPTIONS probes; no accounts, uploads or clinical data."""

import asyncio
import os
from urllib.parse import urlsplit

import httpx
import pytest

pytestmark = [pytest.mark.live, pytest.mark.smoke]
_TRANSIENT_EDGE_STATUS = frozenset({429, 502, 503, 504})


async def _get_with_transient_retry(
    client: httpx.AsyncClient, url: str, *, max_attempts: int = 3
) -> httpx.Response:
    """Retry only idempotent GET probes on transient edge throttling or gateway blips."""
    for attempt in range(1, max_attempts + 1):
        response = await client.get(url)
        if response.status_code not in _TRANSIENT_EDGE_STATUS or attempt == max_attempts:
            return response
        retry_after = response.headers.get("retry-after", "")
        try:
            delay = max(1.0, min(float(retry_after), 10.0))
        except ValueError:
            delay = float(attempt * 2)
        await asyncio.sleep(delay)
    raise AssertionError("unreachable")


@pytest.fixture
def deployments():
    urls = {}
    for name in ("BACKEND", "FRONTEND"):
        raw = os.environ.get(f"QC_LIVE_{name}_URL", "").rstrip("/")
        parsed = urlsplit(raw)
        assert (
            parsed.scheme == "https"
            and parsed.hostname
            and not parsed.username
            and not parsed.query
            and parsed.path == ""
        ), "Live probes require explicit HTTPS deployment origins"
        urls[name.lower()] = raw
    return urls


@pytest.mark.parametrize(
    "target,path", [("backend", "/api/health"), ("backend", "/api/ready"), ("frontend", "/api/health")]
)
async def test_deployed_backend_and_frontend_proxy_are_healthy(deployments, target, path):
    async with httpx.AsyncClient(timeout=45, trust_env=False) as client:
        response = await _get_with_transient_retry(client, deployments[target] + path)
    assert response.status_code == 200
    assert response.json()["service"] == "quick-clinic-backend"
    assert response.json()["status"] in ("ok", "ready")


async def test_deployed_backend_sets_security_headers(deployments):
    async with httpx.AsyncClient(timeout=45, trust_env=False) as client:
        response = await _get_with_transient_retry(client, deployments["backend"] + "/api/health")
    assert response.status_code == 200
    assert response.headers.get("x-content-type-options", "").lower() == "nosniff"
    assert response.headers.get("x-frame-options", "").upper() == "DENY"
    assert "no-store" in response.headers.get("cache-control", "").lower()


@pytest.mark.parametrize("target", ["backend", "frontend"])
async def test_deployment_does_not_expose_private_files_without_authentication(deployments, target):
    async with httpx.AsyncClient(timeout=45, trust_env=False) as client:
        response = await _get_with_transient_retry(
            client, deployments[target] + "/api/patients/me/medical-documents"
        )
    assert response.status_code == 401
    assert "documents" not in response.json()
    assert "no-store" in response.headers["cache-control"]


async def test_socket_transport_is_served_by_the_same_backend(deployments):
    async with httpx.AsyncClient(timeout=45, trust_env=False) as client:
        response = await _get_with_transient_retry(
            client, deployments["backend"] + "/socket.io/?EIO=4&transport=polling"
        )
    assert response.status_code == 200
    assert response.text.startswith('0{"sid":')
    # This is an unauthenticated Engine.IO handshake, never a chat room join.


async def test_frontend_login_renders(deployments):
    async with httpx.AsyncClient(timeout=45, trust_env=False) as client:
        response = await _get_with_transient_retry(client, deployments["frontend"] + "/auth/login")
    assert response.status_code == 200
    assert 'type="password"' in response.text
    assert 'id="email"' in response.text
