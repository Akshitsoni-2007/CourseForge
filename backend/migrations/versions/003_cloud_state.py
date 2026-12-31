"""Shared state for multiple backend instances. All tables are in public."""
from alembic import op
import sqlalchemy as sa

revision = "003_cloud_state"
down_revision = "002_security"


def upgrade():
    op.create_table("cf_ai_state",
        sa.Column("session_id", sa.Text(), primary_key=True),
        sa.Column("owner_id", sa.Text(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("ciphertext", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
        sa.ForeignKeyConstraint(["session_id"], ["public.session.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["public.user.id"], ondelete="CASCADE"),
        schema="public")
    op.create_index("ix_cf_ai_state_expiry", "cf_ai_state", ["expires_at"], schema="public")
    op.create_table("cf_api_limit",
        sa.Column("owner_id", sa.Text(), primary_key=True),
        sa.Column("costly", sa.Boolean(), primary_key=True),
        sa.Column("window", sa.BigInteger(), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["public.user.id"], ondelete="CASCADE"),
        schema="public")


def downgrade():
    raise RuntimeError("Keep shared state migration intact.")