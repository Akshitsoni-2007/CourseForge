# CourseForge

Turn a public YouTube playlist into a course you can finish. Organize videos into modules, practice at checkpoints, and connect what you learn in a personal knowledge graph.

**Account-based learning workspace** Â· [Quick start](#quick-start) Â· [User guide](docs/guide.md) Â· [Architecture](docs/architecture.md)

## How it works

1. **Import a playlist.** Paste a YouTube playlist URL to build a course in playlist order. Videos open on YouTube.
2. **Plan the course.** Generate an optional roadmap, then edit module boundaries, objectives and milestones before saving.
3. **Practice as you go.** Each saved module ends with a checkpoint. Try the exercise, reveal the worked solution when ready and mark it complete to unlock the next module.
4. **Map your skills.** Link courses, subjects, concepts and skills in the Knowledge Center. Review suggested prerequisites and rate your own proficiency independently of course completion.
5. **Track progress.** Resume the next unlocked lesson, set weekly goals and explore completion trends, streaks and a year of activity.

## Stack

| Layer | Technology |
| --- | --- |
| Interface | Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, React Bits, Lucide |
| Knowledge graph | React Flow, D3 Force |
| API | Python, FastAPI, SQLModel |
| Storage | PostgreSQL 17, Alembic and Better Auth |
| Integrations | YouTube Data API v3, Groq, NVIDIA NIM |

## Quick start

The commands below use PowerShell from the repository root. The development environment uses Python 3.14 and Node.js 24. Start Docker Desktop before setup.

### 1. Install dependencies

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock
npm.cmd ci --prefix frontend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Enable the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) and set `YOUTUBE_API_KEY` in the root `.env` for playlist imports. Restrict the key to that API.

### 2. Configure account storage

Use PostgreSQL for Phase 7. For a new database, set a strong URL-safe POSTGRES_PASSWORD in the root .env and use the same value in DATABASE_URL. Keep existing database credentials unchanged. Back up existing data before migration.

```powershell
docker compose up -d db
cd backend
.venv\Scripts\python.exe setup_auth.py
cd ../frontend
node --env-file=.env.local --import tsx migrate-auth.ts
cd ../backend
.venv\Scripts\python.exe -m alembic upgrade head
cd ..
```

Run setup_auth.py once. It creates frontend/.env.local without overwriting an existing file. Keep both environment files private.

### 3. Start the API and frontend

In one terminal:

```powershell
cd backend
.venv\Scripts\python.exe -m uvicorn main:app --reload --no-access-log
```

In a second terminal:

```powershell
cd frontend
npm.cmd run dev
```

Open [CourseForge](http://127.0.0.1:3000) or browse the [FastAPI documentation](http://127.0.0.1:8000/docs).

## Interface

The library supports list and grid layouts, channel search and playlist import in a dialog. The dashboard shows your latest active course first. Geist and Newsreader are served locally. Tailwind utilities use the same light and dark colors as the graph and course views.

Shared controls come from [shadcn/ui](https://ui.shadcn.com/) and the weekly counter uses [React Bits](https://reactbits.dev/). Their source and license notices are in [the UI directory](frontend/app/components/ui).

## AI usage and privacy

Playlist imports, basic progress tracking, manual graph editing and analytics work without an AI key. For generated roadmaps, exercises and topic suggestions, add a [Groq](https://console.groq.com/keys) or [NVIDIA](https://build.nvidia.com/) key in **AI settings**.

Generation sends selected course metadata to the active provider. CourseForge caches results to limit repeat requests. Connection tests also use provider quota. AI keys stay in server memory for up to eight hours or until the API restarts.

## Account setup

Open http://127.0.0.1:3000. New accounts use Google OAuth. Email registration, verification emails and password reset are disabled.

New accounts must use gmail.com, outlook.com, hotmail.com, live.com, yahoo.com, icloud.com, proton.me or protonmail.com. Add reviewed institutional domains to CF_TRUSTED_DOMAINS as a comma-separated list. Exact domain matching excludes other providers, including legitimate custom domains. Google supplies verified identity information.

Sign in exclusively with Google. For an existing verified account, use the Google identity with the same verified email. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET locally and register http://127.0.0.1:3000/api/auth/callback/google. Existing sessions require a new login after the switch.

Use Account to revoke sessions or delete your CourseForge account. Deletion requires a fresh Google confirmation with the linked identity and typing DELETE within five minutes. It removes the private library, progress, knowledge graph, AI settings and all sessions. Your Google account stays intact. Legacy libraries in the shared public schema require migration to a private workspace before deletion.

### Existing library

Verify your account before adding any new data. Stop FastAPI and run the following in backend, substituting your verified email.

```powershell
.venv\Scripts\python.exe assign_library.py you@example.com
.venv\Scripts\python.exe assign_library.py you@example.com --apply
```

The first command previews the course count. The second associates the existing public schema with one account. It refuses to replace personalized work or reassign a claimed library. Restart FastAPI afterwards.

### Production configuration

For separate Vercel deployments, follow [the Vercel deployment guide](docs/deployment.md). The hosted configuration uses encrypted shared AI state and database-backed rate limits instead of the local single-worker setup described below.

- Serve Next.js over HTTPS and keep FastAPI and PostgreSQL private. Use the same PostgreSQL database for AUTH_DATABASE_URL (postgresql://) and DATABASE_URL (postgresql+psycopg://).
- Set a persistent random BETTER_AUTH_SECRET, BETTER_AUTH_URL and matching backend AUTH_ISSUER to the canonical HTTPS origin (no trailing slash). Set AUTH_JWKS_URL to the frontend /api/auth/jwks endpoint. Set INTERNAL_API_URL to the private FastAPI origin.
- Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Register /api/auth/callback/google on the canonical origin.
- Legacy local identities remain blocked in production. Use a fresh cloud database or arrange a safe identity migration.
- Rate limits share a counter per route by default. Set CF_TRUSTED_IP_HEADER only behind a trusted proxy which overwrites that header and blocks direct connections.
- Run the database migrations before serving traffic. Keep one API worker while session keys and request limits are in memory. Validate OAuth, backups, session revocation and proxy rate limits before public launch.

## Verification

Run these checks from the repository root:

```powershell
Push-Location backend
.venv\Scripts\python.exe -m pytest -q
Pop-Location
npm.cmd test --prefix frontend
npm.cmd run build --prefix frontend
```

After building, run the isolated integration and Chrome tests from backend. The local PostgreSQL role needs permission to create a temporary database.

```powershell
cd backend
.venv\Scripts\python.exe check_auth.py --browser
```

The suite starts its own servers on ports 3107 and 8107. It deletes only the randomly named test database it creates.
