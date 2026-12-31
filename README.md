# CourseForge

Turn a public YouTube playlist into a course you can finish. Organize videos into modules, practice at checkpoints, and connect what you learn in a personal knowledge graph.

**Local, single-user application** · [Quick start](#quick-start) · [User guide](docs/guide.md) · [Architecture](docs/architecture.md)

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
| Storage | PostgreSQL 17 with Docker Compose or local SQLite |
| Integrations | YouTube Data API v3, Groq, NVIDIA NIM |

## Quick start

The commands below use PowerShell from the repository root. The development environment uses Python 3.14 and Node.js 24. Docker Desktop is optional for SQLite.

### 1. Install dependencies

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock
npm.cmd ci --prefix frontend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Enable the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) and set `YOUTUBE_API_KEY` in the root `.env` for playlist imports. Restrict the key to that API.

### 2. Choose storage

**SQLite** works out of the box. Leave `DATABASE_URL` commented out and the API will create `backend/courses.db`.

**PostgreSQL** is the primary development setup. For a fresh database, start Docker Desktop, set a unique URL-safe `POSTGRES_PASSWORD` in `.env`, then uncomment `DATABASE_URL` and replace the password placeholder with the same value. Run:

```powershell
docker compose up -d db
```

Switching databases does not copy existing records. See the [migration notes](docs/guide.md#one-time-move-from-sqlite-to-local-postgresql) before switching an existing library.

### 3. Start the API and frontend

In one terminal:

```powershell
cd backend
.venv\Scripts\python.exe -m uvicorn main:app --reload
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

**Keep the app on localhost.** Courses and generated content are shared across browser sessions. Authentication and per-user isolation are planned before public deployment.

## Verification

Run these checks from the repository root:

```powershell
Push-Location backend
.venv\Scripts\python.exe -m pytest -q
Pop-Location
npm.cmd test --prefix frontend
npm.cmd run build --prefix frontend
```

With both servers running and Chrome installed:

```powershell
cd frontend
node tests/navigation.mjs
node tests/knowledge.mjs
node tests/insights.mjs
node tests/studio.mjs
```

## Roadmap

- Expand accessibility checks across desktop and mobile.
- Add authentication and isolate each learner’s data.
- Harden the application and prepare deployment documentation.