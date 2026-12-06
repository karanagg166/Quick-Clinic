"""A password change or reset revokes every session and socket ticket issued before it."""

import re
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi import HTTPException
from sqlalchemy import insert, select, text

from app.core.security import SOCKET_AUDIENCE, issue_token
from app.infrastructure.database import metadata, new_id, tables, utcnow
from app.infrastructure.realtime import sessions

ROOT = Path(__file__).resolve().parents[3]
MIGRATION = "20261206120000_user_token_version"


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


async def test_password_change_revokes_other_sessions_and_keeps_the_current_browser(client, seed_user):
    user = await seed_user()
    other_device = issue_token(user)
    response = await client.post(
        "/api/user/change-password",
        headers=bearer(issue_token(user)),
        json={"userId": user["id"], "currentPassword": "password123", "newPassword": "new-password123"},
    )
    assert response.status_code == 200
    assert response.json() == {"message": "Password changed successfully"}
    renewed = client.cookies.get("token")
    assert renewed
    client.cookies.clear()
    assert (await client.get(f"/api/user/{user['id']}", headers=bearer(other_device))).status_code == 401
    assert (await client.get(f"/api/user/{user['id']}", headers=bearer(renewed))).status_code == 200


async def test_password_reset_revokes_existing_sessions_and_new_login_works(client, db, seed_user):
    user = await seed_user()
    stolen = issue_token(user)
    await db.execute(
        insert(tables["Otp"]).values(
            id=new_id(), userId=user["id"], email=user["email"], code="123456",
            createdAt=utcnow(), expiresAt=utcnow() + timedelta(minutes=10),
        )
    )
    response = await client.post(
        "/api/user/reset-password",
        json={"email": user["email"], "otp": "123456", "newPassword": "replacement-password"},
    )
    assert response.status_code == 200
    assert (await client.get(f"/api/user/{user['id']}", headers=bearer(stolen))).status_code == 401
    login = await client.post("/api/user/login", json={"email": user["email"], "password": "replacement-password"})
    assert login.status_code == 200
    assert (await client.get(f"/api/user/{user['id']}")).status_code == 200  # fresh cookie carries the version


async def test_socket_ticket_from_before_a_password_change_is_rejected(db, seed_user):
    user = await seed_user()
    ticket = issue_token(user, audience=SOCKET_AUDIENCE, expires_seconds=600)
    users = tables["User"]
    await db.execute(users.update().where(users.c.id == user["id"]).values(tokenVersion=users.c.tokenVersion + 1))
    with pytest.raises(HTTPException) as error:
        await sessions.authenticate(db, ticket)
    assert error.value.status_code == 401
    version = (await db.execute(select(users.c.tokenVersion).where(users.c.id == user["id"]))).scalar_one()
    fresh = issue_token({**user, "tokenVersion": version}, audience=SOCKET_AUDIENCE, expires_seconds=600)
    assert (await sessions.authenticate(db, fresh))["user"]["id"] == user["id"]


def test_token_version_migration_is_identical_across_runners_and_mapped():
    sql = (ROOT / f"prisma/migrations/{MIGRATION}/migration.sql").read_text()
    assert (ROOT / f"supabase/migrations/{MIGRATION}.sql").read_text() == sql
    assert (ROOT / "backend/alembic/versions/0005_user_token_version.sql").read_text() == sql
    assert 'ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0' in sql
    column = metadata.tables["User"].c.tokenVersion
    assert not column.nullable and column.server_default.arg.text == "0"
    prisma_user = re.search(r"model User {(.*?)\n}", (ROOT / "prisma/schema.prisma").read_text(), re.S)[1]
    assert re.search(r"^\s+tokenVersion\s+Int\s+@default\(0\)$", prisma_user, re.M)


@pytest.mark.postgres
async def test_token_version_migration_is_idempotent_on_postgres(pg_engine):
    sql = (ROOT / f"prisma/migrations/{MIGRATION}/migration.sql").read_text()
    body = "\n".join(line for line in sql.splitlines() if not line.lstrip().startswith("--"))
    async with pg_engine.begin() as connection:
        for statement in filter(str.strip, body.split(";")):
            await connection.execute(text(statement))  # column already created by metadata
        default = (await connection.execute(text(
            "SELECT column_default FROM information_schema.columns WHERE table_schema = current_schema() "
            "AND table_name = 'User' AND column_name = 'tokenVersion'"
        ))).scalar_one()
    assert default == "0"
