# CourseForge user guide

[Back to the project](../README.md)

## Dashboard and analytics

Open /dashboard to resume the next unlocked lesson or checkpoint, set a weekly goal and see upcoming milestones. Open /analytics for completion trends, skill ratings and activity. Both pages use saved data only. Recommendations look for planned or paused courses that cover required beginner or unrated skills without requiring another such skill.

Lifetime totals include earlier progress. Completion records start when tracking is installed. Each checked lesson and completed exercise counts once. Undoing a check, replacing a checkpoint or deleting a course removes the corresponding dated progress. A course finish is counted separately in trends. Video hours sum known durations and do not measure time spent studying.

Streaks use local browser dates and Monday weeks. A streak remains active through the current day or week if the previous period had activity. Weekly targets are shared in this single-user database. With both servers running, run node tests/insights.mjs in frontend to check the live views and test edits against fixtures.

## Knowledge Center

Open /knowledge. Courses reflect the library on entry and when the tab regains focus. Nodes stay fixed. Pan or zoom the canvas and use Reset layout to rebuild and save a spaced arrangement for the whole graph. Global switches to a one-hop view around the selected node. Select a node to edit outgoing connections or inspect incoming ones. Arrows point from source to target. Dashed links indicate prerequisites. To merge two nodes of the same type, open Edit node. The destination keeps its rating. Deleting a course removes its links, position and cached analysis but keeps personal topics.

Analyze course sends the title and up to 24 sampled module titles (lesson titles without a roadmap) to the active provider. The latest successful response per course is cached by prepared request including model. Progress and skill edits cost no tokens. Review before adding suggestions. Matching names within a type reuse existing nodes. The skill profile highlights required skills rated beginner or unrated for review. These are suggestions, not an assessment.

The API adds Knowledge and Insight tables on startup. A revision protects the single-user graph document from stale writes. Run node tests/knowledge.mjs from frontend with the dev server running for a Chrome test with intercepted API traffic.

## Exercise checkpoints

### Navigation and progress

The root opens /courses. Library status filters are stored in the URL. Course routes use /courses/{courseId}, /courses/{courseId}/learn/{lessonId} and /courses/{courseId}/exercise/{endLessonNumber}. The exercise number is the module's inclusive ending position. Editing module boundaries can change that address. Lesson pages link out to YouTube. The dashboard and analytics combine current progress with dated completions. AI settings live at /settings.

Each checkbox updates immediately. Saves run in order for each course. A failed save rolls back that change and presents a retry button. The selected theme persists across visits. Module expansion and list mode are remembered within the tab per course and roadmap revision.

The frontend uses app/components for shared screens, app/hooks for course state, app/services for API requests and app/types.ts for shared definitions. With the development server running on port 3000, run `node tests/navigation.mjs` in frontend for an isolated Chrome check. It intercepts API traffic with test data, including a simulated save failure.

### Practice flow

Each saved module ends with one required exercise. Courses without a saved roadmap remain available as ordinary playlists. Choose Generate exercise to send the module, course title and selected lesson metadata to your active provider. Large modules use up to 18 lessons sampled across the module. Each generated question and worked solution is stored in the database and reused when you return.

Work independently and reveal the solution when ready. Finish the module lessons and choose Mark Complete & Continue to unlock the next module. This is self-reported practice. Course progress counts lessons and checkpoints equally and does not certify mastery. No code is executed or graded.

Changing a module's content or lesson range resets that module's exercise when the roadmap is saved. Unchanged modules retain their exercises. Deleting the course removes its exercises. The new table is created when the API starts.

Run `.venv\Scripts\python -m pytest -q` in backend for offline tests. Optional `.venv\Scripts\python check_exercise.py` requires a saved roadmap and running servers. It uses a live Groq request with a disposable copy and removes that copy after the check.

## Roadmaps and removal

Open AI settings in the header. Choose a provider, paste its key, then select Save & use. Test connection sends a small structured request and uses quota. Choose AI draft to reuse matching batches or Regenerate to request new ones. No transcript or video is sent. Saved roadmaps remain editable without a key.

| Provider | Model | Key setup |
| --- | --- | --- |
| Groq | openai/gpt-oss-120b | https://console.groq.com/keys |
| NVIDIA NIM | nvidia/nemotron-3.5-lightning-30b-a3b | https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b |

Switch between saved providers using Use. NVIDIA requests disable thinking for roadmaps and request a 512-token reasoning budget for exercises. An error never sends your request to another provider. Remove key clears that provider from the current session without revoking the credential at the provider.

Keep AI keys out of .env. The local API holds them in memory for one browser session, up to eight hours from first save or until a backend restart. The browser receives an opaque HttpOnly session cookie. Close the settings panel after use and remove keys before leaving a shared machine. Use a single backend process. This is a local, single-user build. Courses and generated content remain shared across browser sessions. Use HTTPS, authentication and per-user data isolation before network deployment.

The backend sends the course title once per request and each lesson as [position, title, optional topics]. It removes repeated title suffixes when possible, favors chapter headings and limits supplementary text to 140 characters per lesson. Imported data stays unchanged. A heuristic estimates request size with a 3,400-token input target and a maximum of 72 lessons per batch. The completion ceiling is 3,000 tokens. Estimates do not guarantee compliance with rate limits.

DraftCache is created at FastAPI startup. Each entry belongs to one course and starting position. Reuse requires an identical prepared request, including the model, schema, prompt and compact metadata. Successful batches are cached immediately. Regeneration replaces each successful batch independently. Deleting a course also removes its cache. Existing saved roadmaps do not automatically populate the cache.

The UI shows tokens reported by the provider for successful requests in the latest generation attempt. This excludes failed responses and is not a remaining-quota meter. There are no automatic retries.

Review module text, adjust end lessons, split or merge before saving. Unsaved edits live in the browser. Reloading discards edits but retains cached AI output. Saving replaces the previous roadmap and keeps lesson progress. Each module begins after its predecessor and the last covers the final video.

Delete course removes the course, lessons, progress and roadmap from the active database in one transaction after confirmation. YouTube and old backups are unchanged. Reimporting starts fresh.

Run `.venv\Scripts\python check_roadmap.py` in backend with both servers running to verify a temporary course lifecycle without using AI quota.

## Windows setup

Use Python 3.14 and Node 24. From the project root in PowerShell, run these once on a fresh clone.

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python -m pip install -r backend\requirements.lock
npm.cmd ci --prefix frontend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Enable YouTube Data API v3 in Google Cloud. Assign a key restricted to that API to YOUTUBE_API_KEY in the root .env file. Keep it out of frontend files and Git. Restart FastAPI after editing .env.

## Run locally

Open two terminals in the project root.

```powershell
cd backend
.venv\Scripts\python -m uvicorn main:app --reload
```

```powershell
cd frontend
npm.cmd run dev
```

Visit http://127.0.0.1:3000 and paste a YouTube URL containing list=. API documentation is at http://127.0.0.1:8000/docs. Only use this single-user build locally.

## Database

With DATABASE_URL unset, the API creates backend/courses.db automatically. Once migrated, start Docker Desktop and run `docker compose up -d db` from the root before starting FastAPI. The courses volume persists across stops. Use `docker compose stop db` after stopping FastAPI. Avoid `down -v` because it deletes the volume.

### One-time move from SQLite to local PostgreSQL

Stop FastAPI first and keep the SQLite file. With an existing SQLite library and no active DATABASE_URL, run these from the root.

```powershell
backend\.venv\Scripts\python backend\migrate_local.py --prepare
docker compose up -d db
backend\.venv\Scripts\python backend\migrate_local.py
```

The script prepares a password in .env, copies courses and lessons with their original IDs, aligns ID sequences and verifies all fields before setting DATABASE_URL. It refuses to replace a different library. Restart FastAPI to use PostgreSQL. To reopen the original snapshot, stop FastAPI, comment out DATABASE_URL and restart. Changes made after migration stay in PostgreSQL.

## Verify

Run `.venv\Scripts\python -m pytest -q` inside backend. Tests use a temporary database and mock YouTube. Run `npm.cmd run build` inside frontend.

See [Architecture](architecture.md) for data flow and scope.