"""EXPLAIN-driven indexes ship identically to every migration runner and the ORM mapping."""

import re
from pathlib import Path

import pytest
from sqlalchemy import text

from app.infrastructure.database import metadata

ROOT = Path(__file__).resolve().parents[3]
MIGRATION = "20261129120000_hot_path_indexes"


def shared_sql():
    return (ROOT / f"prisma/migrations/{MIGRATION}/migration.sql").read_text()


def test_hot_path_index_sql_is_identical_across_runners_and_mapped_in_metadata():
    sql = shared_sql()
    assert (ROOT / f"supabase/migrations/{MIGRATION}.sql").read_text() == sql
    assert (ROOT / "backend/alembic/versions/0004_hot_path_indexes.sql").read_text() == sql
    names = set(re.findall(r'CREATE INDEX IF NOT EXISTS "([^"]+)"', sql))
    assert len(names) == 3
    mapped = {index.name for table in metadata.tables.values() for index in table.indexes}
    assert names <= mapped


@pytest.mark.postgres
async def test_hot_path_index_sql_is_idempotent_on_postgres(pg_engine):
    body = "\n".join(line for line in shared_sql().splitlines() if not line.lstrip().startswith("--"))
    async with pg_engine.begin() as connection:
        for statement in filter(str.strip, body.split(";")):
            await connection.execute(text(statement))  # already created by metadata: must be a no-op
        found = (await connection.execute(text(
            "SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND indexname IN "
            "('Appointment_patientId_status_idx','NotificationOutbox_dispatch_idx',"
            "'NotificationOutbox_targetUserId_createdAt_undelivered_idx')"))).scalars().all()
    assert len(set(found)) == 3
