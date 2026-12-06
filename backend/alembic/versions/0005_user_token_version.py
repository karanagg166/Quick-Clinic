"""Add User.tokenVersion so a password change or reset revokes older sessions."""

from pathlib import Path

from alembic import op

revision = "0005_user_token_version"
down_revision = "0004_hot_path_indexes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    sql = Path(__file__).with_suffix(".sql").read_text()
    body = "\n".join(line for line in sql.splitlines() if not line.lstrip().startswith("--"))
    for statement in body.split(";"):
        if statement.strip():
            op.execute(statement)


def downgrade() -> None:
    op.execute('ALTER TABLE "User" DROP COLUMN IF EXISTS "tokenVersion"')
