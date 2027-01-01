"""Only verified Better Auth tokens authorize API requests."""
import os
import hmac
import cloudstate
from collections import deque
from threading import Lock
from time import monotonic
from functools import lru_cache

import jwt
from fastapi import HTTPException, Request
from sqlalchemy import text


@lru_cache(maxsize=1)
def keys():
    return jwt.PyJWKClient(os.getenv("AUTH_JWKS_URL", "http://127.0.0.1:3000/api/auth/jwks"), timeout=5)


buckets = {}
lock = Lock()


def authorize(request: Request):
    shared = os.getenv("CF_PROXY_SECRET")
    if (os.getenv("VERCEL") == "1" or shared) and (not shared or not hmac.compare_digest(
            request.headers.get("x-cf-proxy", "").encode(), shared.encode())):
        raise HTTPException(403, "Use the CourseForge website.")
    auth = request.headers.get("authorization", "")
    if not auth.startswith("Bearer ") or len(auth) > 8192:
        raise HTTPException(401, "Sign in first.")
    token = auth[7:]
    try:
        key = keys().get_signing_key_from_jwt(token)
        claims = jwt.decode(token, key.key, algorithms=["EdDSA"], audience="courseforge-api",
                            issuer=os.getenv("AUTH_ISSUER", "http://127.0.0.1:3000"),
                            options={"require": ["sub", "sid", "iat", "exp"]})
    except (jwt.PyJWTError, ValueError, TypeError):
        raise HTTPException(401, "Invalid or expired session.") from None
    if claims.get("verified") is not True:
        raise HTTPException(403, "Verify your email first.")
    # A signature alone cannot detect logout or a remotely revoked session.
    from main import engine
    local = os.getenv("AUTH_ISSUER", "http://127.0.0.1:3000") in (
        "http://127.0.0.1:3000", "http://localhost:3000")
    with engine.begin() as db:
        valid = db.execute(text("""
            SELECT 1 FROM public.session s JOIN public."user" u ON s."userId"=u.id
            WHERE s.id=:sid AND u.id=:uid AND u."emailVerified"
              AND s."expiresAt" > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
              AND EXISTS (SELECT 1 FROM public.account a WHERE a."userId"=u.id AND a."providerId"='google')
              AND (:local OR NOT EXISTS (SELECT 1 FROM cf_local_identity WHERE id=u.id))
        """), {"sid": claims["sid"], "uid": claims["sub"], "local": local}).first()
        if not valid:
            raise HTTPException(401, "Session revoked or inbox verification required.")
        if cloudstate.enabled():
            cloudstate.rate_limit(db, claims["sub"], request.method == "POST")
    request.state.user = claims["sub"]
    request.state.login = claims["sid"]
    if cloudstate.enabled():
        return
    now = monotonic()
    costly = request.method == "POST"
    with lock:
        for k in list(buckets):
            if not buckets[k] or buckets[k][-1] <= now - 60:
                del buckets[k]
        bucket = buckets.setdefault((claims["sub"], costly), deque())
        while bucket and bucket[0] <= now - 60:
            bucket.popleft()
        if len(bucket) >= (20 if costly else 240):
            raise HTTPException(429, "Too many requests. Try again in one minute.")
        bucket.append(now)