"""Regression tests for defects found in the backend review (Nov 2026)."""

import asyncio
import json
import logging
from datetime import timedelta

import pytest
from sqlalchemy import func, insert, select, update

from app.core.security import issue_token
from app.features.auth.service import MAX_OTP_FAILURES
from app.features.operations import outbox as outbox_module
from app.features.operations.outbox import dispatch_outbox
from app.infrastructure.database import new_id, tables, utcnow


def auth(user):
    return {"authorization": f"Bearer {issue_token(user)}"}


async def add_otp(db, user, code="123456"):
    await db.execute(insert(tables["Otp"]).values(
        id=new_id(), userId=user["id"], email=user["email"], code=code, createdAt=utcnow() - timedelta(seconds=5),
        expiresAt=utcnow() + timedelta(minutes=10)))


async def test_otp_is_burned_after_repeated_wrong_codes_even_across_ip_addresses(client, db, seed_user):
    user = await seed_user()
    await add_otp(db, user)
    for attempt in range(MAX_OTP_FAILURES):
        response = await client.post("/api/user/reset-password", json={
            "email": user["email"], "otp": f"{attempt:06d}", "newPassword": "replacement-password"})
        assert response.status_code == 400
    # The correct code no longer works: the attacker cannot keep guessing.
    response = await client.post("/api/user/reset-password", json={
        "email": user["email"], "otp": "123456", "newPassword": "replacement-password"})
    assert response.status_code == 400
    assert (await db.execute(select(func.count()).select_from(tables["Otp"]))).scalar_one() == 0
    failures = (await db.execute(select(func.count()).select_from(tables["AuditLog"]).where(
        tables["AuditLog"].c.action == "OTP Verification Failed"))).scalar_one()
    assert failures == MAX_OTP_FAILURES


async def test_otp_still_works_after_fewer_failures(client, db, seed_user):
    user = await seed_user()
    await add_otp(db, user)
    for attempt in range(MAX_OTP_FAILURES - 1):
        assert (await client.post(f"/api/user/{user['id']}/otp/verify", headers=auth(user),
                                  json={"otp": f"{attempt:06d}"})).status_code == 400
    assert (await client.post(f"/api/user/{user['id']}/otp/verify", headers=auth(user),
                              json={"otp": "123456"})).status_code == 200


@pytest.fixture
async def slot_scenario(db, seed_user):
    doctor, patient, other = await seed_user("DOCTOR"), await seed_user(), await seed_user()
    start = utcnow() + timedelta(days=2)
    slot = dict(id=new_id(), doctorId=doctor["doctorId"], date=start.date(), startTime=start,
                endTime=start + timedelta(minutes=30), status="AVAILABLE")
    await db.execute(insert(tables["Slot"]).values(**slot))
    return doctor, patient, other, slot


async def test_retried_hold_returns_the_same_live_lease_but_never_to_another_patient(client, slot_scenario):
    doctor, patient, other, slot = slot_scenario
    body = {"slotId": slot["id"], "doctorId": doctor["doctorId"]}
    first = await client.post("/api/appointments/hold", headers=auth(patient), json=body)
    retry = await client.post("/api/appointments/hold", headers=auth(patient), json=body)
    assert first.status_code == retry.status_code == 201
    assert first.json()["holdToken"] == retry.json()["holdToken"]
    assert (await client.post("/api/appointments/hold", headers=auth(other), json=body)).status_code == 409


async def test_retried_offline_confirmation_returns_the_booking_instead_of_409(client, db, slot_scenario):
    doctor, patient, other, slot = slot_scenario
    hold = (await client.post("/api/appointments/hold", headers=auth(patient),
                              json={"slotId": slot["id"], "doctorId": doctor["doctorId"]})).json()
    body = {"slotId": slot["id"], "doctorId": doctor["doctorId"], "holdToken": hold["holdToken"],
            "paymentMethod": "OFFLINE"}
    first = await client.post("/api/appointments/confirm", headers=auth(patient), json=body)
    retry = await client.post("/api/appointments/confirm", headers=auth(patient), json=body)
    assert first.status_code == retry.status_code == 201
    assert first.json()["appointment"]["id"] == retry.json()["appointment"]["id"]
    assert (await client.post("/api/appointments/confirm", headers=auth(other), json=body)).status_code == 409
    count = (await db.execute(select(func.count()).select_from(tables["Appointment"]))).scalar_one()
    assert count == 1


async def add_outbox(db, ident, target="patient", created_offset=0):
    await db.execute(insert(tables["NotificationOutbox"]).values(
        id=ident, eventId=ident, channel="SOCKET_NOTIFICATION", targetUserId=target, payload={"m": ident},
        status="PENDING", createdAt=utcnow() + timedelta(seconds=created_offset)))


async def test_outbox_backs_off_with_jitter_then_parks_poison_intents_without_blocking_newer(db, monkeypatch):
    import app.infrastructure.realtime as realtime

    await add_outbox(db, "old")
    await add_outbox(db, "new", created_offset=1)
    delivered = []

    async def publish(channel, target, payload):
        if payload["m"] == "old":
            raise RuntimeError("transport down")
        delivered.append(payload["m"])

    monkeypatch.setattr(realtime, "publish_outbox", publish)
    table = tables["NotificationOutbox"]
    delays = []
    for _ in range(outbox_module.MAX_ATTEMPTS):
        before = utcnow()
        assert await dispatch_outbox(db) == {"delivered": 0, "failed": 1}  # "new" waits behind "old"
        row = (await db.execute(select(table).where(table.c.id == "old"))).mappings().one()
        if row["nextAttemptAt"] is not None:
            delays.append((row["nextAttemptAt"] - before).total_seconds())
        await db.execute(update(table).where(table.c.id == "old", table.c.nextAttemptAt.is_not(None))
                         .values(nextAttemptAt=utcnow() - timedelta(seconds=1)))
    assert delays[0] >= 1 and delays[3] > delays[0]  # exponential, never zero
    assert max(delays) <= outbox_module.RETRY_CAP_SECONDS
    parked = (await db.execute(select(table).where(table.c.id == "old"))).mappings().one()
    assert parked["status"] == "FAILED" and parked["nextAttemptAt"] is None
    assert parked["lastError"] == outbox_module.DEAD_LETTER_ERROR
    assert await dispatch_outbox(db) == {"delivered": 1, "failed": 0}
    assert delivered == ["new"]


async def test_request_ids_are_propagated_validated_and_logged_as_json(client, caplog):
    from app.core.observability import JsonFormatter

    caplog.set_level(logging.INFO, logger="quickclinic.access")
    echoed = await client.get("/api/health", headers={"X-Request-ID": "trace-abc-12345"})
    assert echoed.headers["x-request-id"] == "trace-abc-12345"
    unsafe = await client.get("/api/health?token=secret", headers={"X-Request-ID": "bad id\n<script>"})
    assert unsafe.headers["x-request-id"] != "bad id\n<script>" and len(unsafe.headers["x-request-id"]) == 32
    records = [r for r in caplog.records if r.name == "quickclinic.access"]
    line = json.loads(JsonFormatter().format(records[0]))
    assert line["request_id"] == "trace-abc-12345" and line["path"] == "/api/health"
    assert line["status"] == 200 and isinstance(line["duration_ms"], float)
    assert all("secret" not in JsonFormatter().format(r) for r in records)


async def test_error_taxonomy_returns_stable_codes(client):
    response = await client.post("/api/user/login", json={"email": 1})
    assert response.status_code == 400 and response.json()["code"] == "INVALID_REQUEST"


async def test_outbox_worker_finishes_its_batch_on_shutdown(monkeypatch):
    from app.core import lifespan

    calls = []

    async def slow_dispatch(database):
        calls.append("start")
        await asyncio.sleep(0.2)
        calls.append("done")

    monkeypatch.setattr(outbox_module, "dispatch_outbox", slow_dispatch)

    class FakeEngine:
        def connect(self):
            class Connection:
                async def __aenter__(self):
                    return None

                async def __aexit__(self, *exc):
                    return False

            return Connection()

    monkeypatch.setattr(lifespan, "engine", FakeEngine())
    stop = asyncio.Event()
    task = asyncio.create_task(lifespan.deliver_pending_notifications(stop))
    await asyncio.sleep(0.05)
    await lifespan.stop_background(task, stop, grace=2)
    assert calls[-1] == "done" and task.done() and not task.cancelled()
