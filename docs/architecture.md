# Architecture

The Next.js client calls /api/courses on its own origin. Next forwards requests to FastAPI on loopback. The backend alone handles credentials. Plain CSS variables control themes.

## Import

POST /api/courses validates the host and extracts the list parameter. Only the ID reaches a fixed YouTube API endpoint. The importer gets playlist metadata, walks playlistItems pages and retrieves videos in batches. It maps results back to playlist order, preserving repeated entries and counting missing videos. No transcript or video is downloaded.

A unique playlist ID prevents duplicate imports. Course and lesson inserts share one transaction. Failed requests leave no partial records. Imports run synchronously. Large playlists may hit proxy timeouts. Add background jobs if this becomes frequent.

## Progress

Lesson IDs identify individual occurrences. PATCH /api/courses/{cid}/lessons/{lid} changes a completion flag. The first check starts the course, the last completes it and undoing a check reopens it. A paused course resumes on a progress change. Progress is self-reported. Library totals use known video durations, not actual study time.

SQLModel maps the same tables to SQLite or PostgreSQL. Startup creates missing tables only. Introduce migrations before changing an existing schema. Add per-user ownership, API data refresh and deletion handling before public release.