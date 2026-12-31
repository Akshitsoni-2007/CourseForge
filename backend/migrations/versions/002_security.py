"""Flag legacy accounts until verified through an actual inbox."""
from alembic import op

revision = "002_security"
down_revision = "001_accounts"


def upgrade():
    op.execute('CREATE TABLE cf_local_identity (id text PRIMARY KEY REFERENCES public."user"(id))')
    op.execute('INSERT INTO cf_local_identity SELECT id FROM public."user"')


def downgrade():
    raise RuntimeError("Keep the verification record intact.")