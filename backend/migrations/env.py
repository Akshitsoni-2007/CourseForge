from alembic import context
from main import engine

with engine.connect() as connection:
    context.configure(connection=connection, version_table="cf_alembic_version")
    with context.begin_transaction():
        context.run_migrations()