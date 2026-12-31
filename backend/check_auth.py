"""Full integration check against an isolated disposable PostgreSQL database."""
import json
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
           BETTER_AUTH_SECRET=secrets.token_urlsafe(48), INTERNAL_API_URL=api, CF_TEST_MAIL="1", CF_TRUSTED_DOMAINS="example.com")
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

def mail(email, prefix):
    for f in (front / ".local-mail").glob("*.json"):
        m = json.loads(f.read_text(encoding="utf8"))
        if m["to"] == email and m["subject"].startswith(prefix):
            f.unlink()
            assert m["url"].startswith(site + "/")
            return m["url"]
    raise AssertionError("Missing local mail")

def ok(r):
    if not r.is_success:
        raise RuntimeError((r.request.url.path, r.status_code, r.text[:180]))
    return r

def account(i):
    c = httpx.Client(base_url=site, headers={"Origin":site,"X-CourseForge":"1"}, timeout=20)
    email = name+str(i)+"@example.com"
    creds = {"email":email,"password":secrets.token_urlsafe(18)}
    ok(c.post("/api/auth/sign-up/email",json=dict(creds,name="Test")))
    assert c.post("/api/auth/sign-in/email",json=creds).status_code==403
    assert c.get("/api/courses").status_code == 401
    verify = c.get(mail(email,"Verify"))
    assert verify.status_code in (200,302,303)
    ok(c.post("/api/auth/sign-in/email",json=creds))
    assert ok(c.get("/api/courses")).json()==[]
    return c,email

with psycopg.connect(pg,autocommit=True) as admin:
    admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    try:
        call(["node","--import","tsx","migrate-auth.ts"],front)
        call([sys.executable,"-m","alembic","upgrade","head"],back)
        start([sys.executable,"-m","uvicorn","main:app","--port","8107","--no-access-log"],back,api)
        start(["node","node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3107"],front,site)
        assert httpx.get(api+"/api/courses").status_code==401
        with httpx.Client(base_url=site,headers={"Origin":site}) as anon:
            for bad in ["invalid","test@mailinator.com","test@gmail.com.bad.test","test@tempmail.com"]:
                r=anon.post("/api/auth/sign-up/email",json={"email":bad,"password":secrets.token_urlsafe(18),"name":"Invalid"})
                assert r.status_code in (400,422),r.status_code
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
        if "--browser" in sys.argv:
            # Only pass the disposable session to the test process.
            test_env = dict(os.environ, CF_TEST_SESSION=json.dumps(dict(a.cookies)))
            for test in ("account", "studio", "navigation", "insights", "knowledge"):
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
        ok(a.post("/api/auth/request-password-reset",json={"email":email,"redirectTo":site+"/reset-password"}))
        r=a.get(mail(email,"Reset"))
        from urllib.parse import parse_qs
        token=parse_qs(urlsplit(r.headers["location"]).query)["token"][0]
        password=secrets.token_urlsafe(18)
        ok(a.post("/api/auth/reset-password",json={"token":token,"newPassword":password}))
        ok(a.post("/api/auth/sign-in/email",json={"email":email,"password":password}))
        assert ok(a.get("/api/ai")).json()["configured"]==[]
        assert ok(a.get("/api/courses/insights")).json()["goal"]==7
        with httpx.Client(base_url=site, headers={"Origin":site},timeout=20) as other:
            ok(other.post("/api/auth/sign-in/email",json={"email":email,"password":password}))
            assert len(ok(a.get("/api/auth/list-sessions")).json())>=2
            ok(a.post("/api/auth/revoke-other-sessions",json={}))
            assert other.get("/api/courses").status_code==401
            ok(other.post("/api/auth/sign-in/email",json={"email":email,"password":password}))
            ok(a.post("/api/auth/change-password",json={"currentPassword":password,
               "newPassword":secrets.token_urlsafe(18),"revokeOtherSessions":True}))
            assert other.get("/api/courses").status_code==401
            assert ok(a.get("/api/courses/insights")).json()["goal"]==7
            print("Session revocation and password change passed")
        print("Verified login, isolation, logout, reset and session-bound keys.")
    finally:
        for p in processes:
            p.terminate()
            p.wait(timeout=10)
        admin.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(name)))