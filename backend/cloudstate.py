"""Shared, encrypted, temporary state for independent serverless workers."""
import json
import os
from time import time

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from sqlalchemy import text


def enabled():
    return os.getenv("VERCEL") == "1" or os.getenv("CF_SHARED_STATE") == "1"


def cipher():
    try:
        return Fernet(os.environ["CF_AI_ENCRYPTION_KEY"].encode("ascii"))
    except (KeyError, ValueError, UnicodeError):
        raise RuntimeError("Set a valid CF_AI_ENCRYPTION_KEY.") from None


def now():
    return int(time())


def load(request):
    from main import engine
    with engine.connect() as conn:
        row = conn.execute(text("""
            SELECT version, ciphertext, expires_at FROM public.cf_ai_state
            WHERE session_id=:sid AND owner_id=:uid AND expires_at>:now
        """), {"sid": request.state.login, "uid": request.state.user, "now": now()}).first()
    if not row:
        return None
    try:
        data = json.loads(cipher().decrypt(row.ciphertext.encode("ascii")))
        if data["owner"] != request.state.user or data["session"] != request.state.login:
            raise ValueError()
        return data, row.version, row.expires_at
    except (InvalidToken, KeyError, ValueError):
        # A rotated encryption key requires re-entering temporary credentials.
        return {"active": "groq", "keys": {}, "verified": []}, row.version, row.expires_at


def save(request, settings, ttl):
    from main import engine
    uid, sid = request.state.user, request.state.login
    stamp = now()
    with engine.begin() as conn:
        # Serialize writes for this login only, including the first write.
        login = conn.execute(text("""
            SELECT id FROM public.session
            WHERE id=:sid AND "userId"=:uid AND "expiresAt" > CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
            FOR UPDATE
        """), {"sid": sid, "uid": uid}).first()
        if not login:
            raise HTTPException(401, "Login expired.")
        conn.execute(text("DELETE FROM public.cf_ai_state WHERE expires_at<=:now"),
                     {"now": stamp})
        row = conn.execute(text("""
            SELECT version FROM public.cf_ai_state WHERE session_id=:sid
        """), {"sid": sid}).first()
        if (row.version if row else 0) != settings.version:
            raise HTTPException(409, "AI settings changed in another request. Refresh and retry.")
        if not settings.keys:
            conn.execute(text("DELETE FROM public.cf_ai_state WHERE session_id=:sid"), {"sid": sid})
            return
        expiry = settings.expires if settings.version else stamp + ttl
        if expiry <= stamp:
            raise HTTPException(409, "AI settings expired. Enter your key again.")
        ciphertext = cipher().encrypt(json.dumps({
            "owner": uid, "session": sid, "active": settings.active,
            "keys": settings.keys, "verified": sorted(settings.verified)
        }).encode()).decode("ascii")
        conn.execute(text("""
            INSERT INTO public.cf_ai_state (session_id, owner_id, version, ciphertext, expires_at)
            VALUES (:sid,:uid,:version,:ciphertext,:expires)
            ON CONFLICT (session_id) DO UPDATE SET version=EXCLUDED.version,
              ciphertext=EXCLUDED.ciphertext, expires_at=EXCLUDED.expires_at
        """), {"sid": sid, "uid": uid, "version": settings.version+1,
               "ciphertext": ciphertext, "expires": expiry})


def rate_limit(db, uid, costly):
    window = now() // 60
    count = db.execute(text("""
        INSERT INTO public.cf_api_limit (owner_id, costly, "window", count)
        VALUES (:uid,:costly,:window,1)
        ON CONFLICT (owner_id,costly) DO UPDATE
        SET count=CASE WHEN cf_api_limit."window"=EXCLUDED."window" THEN cf_api_limit.count+1 ELSE 1 END,
            "window"=EXCLUDED."window" RETURNING count
    """), {"uid": uid, "costly": costly, "window": window}).scalar_one()
    if count > (20 if costly else 240):
        raise HTTPException(429, "Too many requests. Try again in one minute.")