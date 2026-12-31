"""One PostgreSQL schema per account, with a separate directory in public."""
from uuid import uuid4
from sqlalchemy import text
from sqlalchemy.schema import CreateSchema
from sqlmodel import SQLModel
from fastapi import HTTPException


def workspace(engine, uid):
    if engine.dialect.name != "postgresql":
        raise HTTPException(503, "Account storage requires PostgreSQL.")
    with engine.begin() as conn:
        row = conn.execute(text("SELECT namespace FROM public.cf_workspace WHERE owner_id=:uid"),
                           {"uid": uid}).scalar()
        if not row:
            conn.execute(text("SELECT pg_advisory_xact_lock(71375011)"))
            row = conn.execute(text("SELECT namespace FROM public.cf_workspace WHERE owner_id=:uid"),
                               {"uid": uid}).scalar()
            if not row:
                row = "cf_" + uuid4().hex
                conn.execute(CreateSchema(row))
                SQLModel.metadata.create_all(conn.execution_options(schema_translate_map={None: row}),
                                             checkfirst=False)
                conn.execute(text("INSERT INTO public.cf_workspace(owner_id,namespace) VALUES (:uid,:n)"),
                             {"uid": uid, "n": row})
    return engine.execution_options(schema_translate_map={None: row})