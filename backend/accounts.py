"""Account erasure with a session-bound Google confirmation."""
from hashlib import sha256
import re

from fastapi import HTTPException
from sqlalchemy import text


def erase(engine, uid, sid, proof):
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", proof):
        raise HTTPException(403, "Verify with Google first.")
    args = {"uid": uid, "sid": sid, "identifier": "cf-delete:" + uid,
            "digest": sha256(f"{sid}:{proof}".encode()).hexdigest()}
    with engine.begin() as db:
        db.execute(text("SET LOCAL lock_timeout = '5s'"))
        db.execute(text("SELECT pg_advisory_xact_lock(71375011)"))
        active = db.execute(text("""
            SELECT u.id FROM public."user" u JOIN public.session s ON u.id=s."userId"
            WHERE u.id=:uid AND s.id=:sid AND u."emailVerified"
              AND s."expiresAt" > timezone('UTC', clock_timestamp())
            FOR UPDATE OF u,s
        """), args).first()
        checked = db.execute(text("""
            DELETE FROM public.verification WHERE identifier=:identifier AND value=:digest
            AND "expiresAt" > timezone('UTC', clock_timestamp()) RETURNING id
        """), args).first()
        if not active or not checked:
            raise HTTPException(403, "Verify this account with Google again.")
        namespace = db.execute(text("""
            SELECT namespace FROM public.cf_workspace WHERE owner_id=:uid FOR UPDATE
        """), args).scalar_one_or_none()
        if namespace is not None:
            if not re.fullmatch(r"cf_[0-9a-f]{32}", namespace):
                raise HTTPException(409, "Your legacy library needs a private workspace before deletion. No data was removed.")
            # RESTRICT prevents deletion of dependencies in other schemas.
            tables = ("completion", "exercise", "draftcache", "insight", "roadmap",
                      "lesson", "course", "knowledge", "weeklygoal")
            db.execute(text("DROP TABLE IF EXISTS " + ", ".join(f'"{namespace}"."{t}"' for t in tables)))
            db.execute(text(f'DROP SCHEMA "{namespace}" RESTRICT'))
        db.execute(text("DELETE FROM public.cf_workspace WHERE owner_id=:uid"), args)
        db.execute(text("DELETE FROM public.cf_local_identity WHERE id=:uid"), args)
        db.execute(text("DELETE FROM public.verification WHERE identifier=:identifier"), args)
        # Foreign keys cascade to sessions, linked accounts, hosted AI keys and limits.
        db.execute(text('DELETE FROM public."user" WHERE id=:uid'), args)