"""Run locally with the API stopped. Refuse to replace any personal data."""
from argparse import ArgumentParser
from sqlalchemy import text
from main import engine

parser = ArgumentParser()
parser.add_argument("email")
parser.add_argument("--apply", action="store_true")
args = parser.parse_args()
with engine.begin() as db:
    db.execute(text("SELECT pg_advisory_xact_lock(71375011)"))
    uid = db.execute(text('SELECT id FROM public."user" WHERE email=:email AND "emailVerified" IS TRUE'),
                     {"email": args.email.strip().lower()}).scalar_one_or_none()
    if not uid:
        raise SystemExit("A verified account with that email is required.")
    if db.execute(text("SELECT 1 FROM public.cf_workspace WHERE namespace='public'")).first():
        raise SystemExit("Library already assigned.")
    existing = db.execute(text("SELECT namespace FROM public.cf_workspace WHERE owner_id=:uid FOR UPDATE"),
                          {"uid": uid}).scalar()
    if existing:
        from sqlalchemy import inspect
        quote = db.dialect.identifier_preparer.quote
        for table in inspect(db).get_table_names(schema=existing):
            if db.execute(text(f"SELECT 1 FROM {quote(existing)}.{quote(table)} LIMIT 1")).first():
                raise SystemExit("Account has data. Refusing to replace it.")
    print("Existing courses:", db.execute(text("SELECT count(*) FROM public.course")).scalar())
    if args.apply:
        db.execute(text("""INSERT INTO public.cf_workspace(owner_id,namespace) VALUES (:uid,'public')
                           ON CONFLICT(owner_id) DO UPDATE SET namespace='public'"""), {"uid": uid})
        print("Assigned to", args.email)
    else:
        print("Dry run. Pass --apply to assign to", args.email)