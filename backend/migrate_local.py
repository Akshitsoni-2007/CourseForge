"""Copy the local SQLite library to the project's PostgreSQL container."""
import re
import secrets
import sys
import time

from dotenv import dotenv_values, set_key
from sqlalchemy import select, text
from sqlalchemy.exc import OperationalError
from sqlmodel import SQLModel, create_engine

from main import ROOT, Course, Lesson

env = ROOT / ".env"
source = ROOT / "backend" / "courses.db"


def migrate():
    config = dotenv_values(env)
    password = config.get("POSTGRES_PASSWORD")
    if not password or password == "replace_me":
        raise SystemExit("Set a local database password before migrating.")
    if not re.fullmatch(r"[A-Za-z0-9_-]+", password):
        raise SystemExit("Use a URL-safe local password.")
    url = f"postgresql+psycopg://courseforge:{password}@127.0.0.1:5432/courseforge"
    if config.get("DATABASE_URL") not in (None, "", url):
        raise SystemExit("Another database is configured. No changes made.")
    if not source.is_file():
        raise SystemExit("SQLite library missing.")
    pg = create_engine(url, hide_parameters=True, connect_args={"connect_timeout": 3})
    for attempt in range(30):
        try:
            with pg.connect() as conn:
                print("PostgreSQL", conn.scalar(text("SHOW server_version")))
            break
        except OperationalError:
            if attempt == 29:
                raise SystemExit("Cannot connect to the local PostgreSQL database.")
            time.sleep(1)

    sqlite = create_engine(f"sqlite:///{source.as_posix()}")
    tables = (Course.__table__, Lesson.__table__)
    with sqlite.connect() as src:
        src.exec_driver_sql("BEGIN IMMEDIATE")
        records = {t.name: [dict(r) for r in src.execute(select(t).order_by(t.c.id)).mappings()]
                   for t in tables}
        with pg.begin() as dst:
            SQLModel.metadata.create_all(dst)
            dst.exec_driver_sql("LOCK TABLE course, lesson IN EXCLUSIVE MODE")
            existing = any(dst.execute(select(t.c.id).limit(1)).first() for t in tables)
            if not existing:
                for t in tables:
                    rows = records[t.name]
                    if rows:
                        dst.execute(t.insert(), rows)
                        dst.execute(text("SELECT setval(pg_get_serial_sequence(:name, 'id'), :last)"),
                                    {"name": t.name, "last": rows[-1]["id"]})
            for t in tables:
                rows = [dict(r) for r in dst.execute(select(t).order_by(t.c.id)).mappings()]
                if rows != records[t.name]:
                    raise SystemExit("Data mismatch. Refusing to overwrite or switch databases.")
                print(t.name, len(rows), "rows matched")
        with pg.connect() as check:
            for t in tables:
                if check.execute(select(t).order_by(t.c.id)).mappings().all() != records[t.name]:
                    raise SystemExit("Post-commit verification failed.")
        if dotenv_values(env) != config:
            raise SystemExit("Configuration changed. Skipping switch.")
        set_key(str(env), "DATABASE_URL", url, quote_mode="never")
        print("Switched to PostgreSQL. SQLite retained.")


if __name__ == "__main__":
    if sys.argv[1:] == ["--prepare"]:
        config = dotenv_values(env)
        if not env.is_file() or config.get("DATABASE_URL"):
            raise SystemExit("Check existing database configuration.")
        if config.get("POSTGRES_PASSWORD") in (None, "", "replace_me"):
            set_key(str(env), "POSTGRES_PASSWORD", secrets.token_urlsafe(32), quote_mode="never")
        print("Local password configured.")
    elif len(sys.argv) == 1:
        migrate()
    else:
        raise SystemExit("Use --prepare or run without arguments.")