"""Full integration check against an isolated disposable PostgreSQL database."""
import json
from hashlib import sha256
import os
import secrets
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit
import httpx
import psycopg
from psycopg import sql
from dotenv import dotenv_values

back = Path(__file__).resolve().parent
front = back.parent / "frontend"
dsn = dotenv_values(back.parent / ".env")["DATABASE_URL"]
pg = dsn.replace("+psycopg", "")
assert urlsplit(pg).hostname in ("127.0.0.1", "localhost")
name = "cf_test_" + secrets.token_hex(6)
db = urlsplit(pg)._replace(path="/" + name).geturl()
site, api = "http://127.0.0.1:3107", "http://127.0.0.1:8107"
env = dict(os.environ, AUTH_DATABASE_URL=db, DATABASE_URL=db.replace("postgresql:", "postgresql+psycopg:"),
           BETTER_AUTH_URL=site, AUTH_ISSUER=site, AUTH_JWKS_URL=site+"/api/auth/jwks",
           BETTER_AUTH_SECRET=secrets.token_urlsafe(48), INTERNAL_API_URL=api, GOOGLE_CLIENT_ID="test.local", GOOGLE_CLIENT_SECRET="local-test", CF_TRUSTED_DOMAINS="example.com")
processes = []
def call(cmd, cwd):
    subprocess.run(cmd, cwd=cwd, env=env, check=True)

def start(cmd, cwd, url):
    p = subprocess.Popen(cmd, cwd=cwd, env=env, stdout=subprocess.DEVNULL)
    processes.append(p)
    for _ in range(70):
        if p.poll() is not None:
            raise RuntimeError("Test server failed to start")
        try:
            httpx.get(url, timeout=2)
            return
        except httpx.HTTPError:
            time.sleep(.25)
    raise RuntimeError("Server not ready")

def ok(r):
    if not r.is_success:
        raise RuntimeError((r.request.url.path, r.status_code, r.text[:180]))
    return r

def account(i):
    c = httpx.Client(base_url=site, headers={"Origin":site,"X-CourseForge":"1"}, timeout=20)
    email = name+str(i)+"@example.com"
    cookies = subprocess.check_output(["node", "--import", "tsx", "tests/google-session.ts", email],
                                      cwd=front, env=env)
    c.cookies.update(json.loads(cookies))
    ok(c.get("/api/courses"))
    return c,email


def confirm(client, expired=False):
    session = ok(client.get("/api/auth/get-session")).json()["session"]
    proof = secrets.token_urlsafe(32)
    digest = sha256((session["id"]+":"+proof).encode()).hexdigest()
    with psycopg.connect(db) as conn:
        conn.execute("""INSERT INTO verification (id,identifier,value,"expiresAt","createdAt","updatedAt")
                     VALUES (%s,%s,%s,now()+%s*interval '1 minute',now(),now())""",
                     (secrets.token_hex(16), "cf-delete:"+session["userId"], digest, -1 if expired else 5))
    client.cookies.set("cf_delete_proof", proof)
    return proof


def remove(client, word="DELETE"):
    return client.request("DELETE", "/api/account", json={"confirmation":word})

with psycopg.connect(pg,autocommit=True) as admin:
    admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    try:
        call(["node","--import","tsx","migrate-auth.ts"],front)
        call([sys.executable,"-m","alembic","upgrade","head"],back)
        start([sys.executable,"-m","uvicorn","main:app","--port","8107","--no-access-log"],back,api)
        start(["node","node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3107"],front,site)
        assert httpx.get(api+"/api/courses").status_code==401
        with httpx.Client(base_url=site,headers={"Origin":site}) as anon:
            for path in ("sign-up/email","sign-in/email","change-password","set-password","request-password-reset","reset-password","delete-user"):
                assert anon.post("/api/auth/"+path,json={}).status_code == 404
            assert remove(anon).status_code in (401,403)
        a,email = account(1)
        b,_ = account(2)
        with psycopg.connect(db) as conn:
            schema = conn.execute('SELECT namespace FROM cf_workspace JOIN "user" ON owner_id=id WHERE email=%s', (email,)).fetchone()[0]
            conn.execute(sql.SQL("SET LOCAL search_path TO {}").format(sql.Identifier(schema)))
            conn.execute("INSERT INTO course (playlist_id,title,channel,thumbnail,skipped,status) VALUES ('example','Test course','CourseForge','',0,'Planned')")
            conn.execute("INSERT INTO lesson (course_id,position,video_id,title,description,thumbnail,complete) VALUES (1,1,'fixture','Lesson','','',false)")
        assert len(ok(a.get("/api/courses")).json()) == 1
        assert ok(b.get("/api/courses")).json() == []
        assert b.get("/api/courses/1").status_code == 404
        if "--browser" in sys.argv or "--account" in sys.argv:
            # Only pass the disposable session to the test process.
            test_env = dict(os.environ, CF_TEST_SESSION=json.dumps(dict(a.cookies)))
            for test in (("account",) if "--account" in sys.argv else ("account", "studio", "navigation", "insights", "knowledge")):
                subprocess.run(["node", f"tests/{test}.mjs"], env=test_env, cwd=front, check=True)
        ok(a.put("/api/courses/insights/goal",json={"target":7}))
        assert ok(a.get("/api/courses/insights")).json()["goal"]==7
        assert ok(b.get("/api/courses/insights")).json()["goal"] is None
        ok(a.put("/api/ai/groq",json={"key":"gsk_test_placeholder_key"}))
        assert ok(a.get("/api/ai")).json()["configured"]==["groq"]
        assert ok(b.get("/api/ai")).json()["configured"]==[]
        bearer={"Authorization":"Bearer "+ok(a.get("/api/auth/token")).json()["token"]}
        assert httpx.get(api+"/api/courses",headers=bearer).status_code==200
        ok(a.post("/api/auth/sign-out",json={}))
        assert httpx.get(api+"/api/courses",headers=bearer).status_code==401
        assert a.get("/api/courses").status_code==401
        a,_ = account(1)
        other,_ = account(1)
        ok(a.post("/api/auth/revoke-other-sessions",json={}))
        assert other.get("/api/courses").status_code==401
        assert remove(a).status_code==403
        challenge = ok(a.post("/api/account/verify",json={})).json()["url"]
        assert challenge.startswith("https://accounts.google.com/") and "nonce=" in challenge and "code_challenge=" in challenge
        denied = a.get("/api/auth/callback/google?state=delete.invalid&code=invalid")
        assert denied.status_code==303 and "deletion=failed" in denied.headers["location"]
        confirm(a,expired=True)
        assert remove(a).status_code==403
        proof=confirm(a)
        b.cookies.set("cf_delete_proof",proof)
        assert remove(b).status_code==403
        assert remove(a,"delete").status_code==422
        ok(remove(a))
        assert a.get("/api/courses").status_code==401
        assert ok(b.get("/api/courses")).json()==[]
        with psycopg.connect(db) as conn:
            assert not conn.execute('SELECT 1 FROM public."user" WHERE email=%s',(email,)).fetchone()
            assert not conn.execute('SELECT 1 FROM pg_namespace WHERE nspname=%s',(schema,)).fetchone()
            conn.execute("UPDATE cf_workspace SET namespace='public'")
        confirm(b)
        assert remove(b).status_code==409
        assert b.get("/api/auth/get-session").json()["user"]
        print("Google-only routes, isolation, logout, deletion guards, private erasure and legacy protection passed.")
    finally:
        for p in processes:
            p.terminate()
            p.wait(timeout=10)
        admin.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(name)))