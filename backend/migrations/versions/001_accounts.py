"""The existing public library remains unmapped until explicitly assigned."""
from alembic import op
import sqlalchemy as sa

revision = "001_accounts"
down_revision = None


def upgrade():
    op.create_table("cf_workspace", sa.Column("owner_id", sa.String(), primary_key=True),
                    sa.Column("namespace", sa.String(), nullable=False, unique=True),
                    sa.ForeignKeyConstraint(["owner_id"], ["user.id"], ondelete="RESTRICT"))


def downgrade():
    raise RuntimeError("Refusing to orphan user libraries.")