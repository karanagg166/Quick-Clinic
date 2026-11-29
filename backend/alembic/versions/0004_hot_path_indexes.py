"""Add hot-path indexes for patient appointment reads and the outbox worker.

The shared SQL (identical in prisma/ and supabase/ migrations) uses plain
CREATE INDEX IF NOT EXISTS so it also runs inside transactional runners. Alembic
builds the same indexes CONCURRENTLY outside a transaction, so production writes
are never blocked while they build.
"""

from pathlib import Path

from alembic import op

revision = "0004_hot_path_indexes"
down_revision = "0003_ai_guardrail_cache"
branch_labels = None
depends_on = None

INDEXES = (
    "Appointment_patientId_status_idx",
    "NotificationOutbox_targetUserId_createdAt_undelivered_idx",
    "NotificationOutbox_dispatch_idx",
)


def _statements():
    sql = Path(__file__).with_suffix(".sql").read_text()
    body = "\n".join(line for line in sql.splitlines() if not line.lstrip().startswith("--"))
    return [statement.strip() for statement in body.split(";") if statement.strip()]


def upgrade() -> None:
    with op.get_context().autocommit_block():
        for statement in _statements():
            op.execute(statement.replace("CREATE INDEX IF NOT EXISTS", "CREATE INDEX CONCURRENTLY IF NOT EXISTS", 1))


def downgrade() -> None:
    with op.get_context().autocommit_block():
        for name in INDEXES:
            op.execute(f'DROP INDEX CONCURRENTLY IF EXISTS "{name}"')
