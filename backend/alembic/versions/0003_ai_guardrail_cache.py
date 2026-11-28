"""Add semantic response cache and content-addressed guardrail scan verdicts."""

from pathlib import Path

from alembic import op

revision = "0003_ai_guardrail_cache"
down_revision = "0002_create_testing_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    sql = Path(__file__).with_suffix(".sql").read_text()
    for statement in sql.split(";"):
        if statement.strip():
            op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE ai_chunk_scan")
    op.execute("DROP TABLE ai_semantic_cache")
