"""Create ignored local configuration without printing credentials."""
from pathlib import Path
from secrets import token_urlsafe
from dotenv import dotenv_values

root = Path(__file__).resolve().parents[1]
url = dotenv_values(root / ".env").get("DATABASE_URL", "")
if not url.startswith("postgresql"):
    raise SystemExit("Configure the root PostgreSQL DATABASE_URL first.")
target = root / "frontend" / ".env.local"
with target.open("x", encoding="utf8") as f:
    f.write("AUTH_DATABASE_URL=" + url.replace("+psycopg", "").replace("$", "\\$") + "\n")
    f.write("BETTER_AUTH_SECRET=" + token_urlsafe(48) + "\n")
    f.write("BETTER_AUTH_URL=http://127.0.0.1:3000\n")
print("Local authentication configuration created.")