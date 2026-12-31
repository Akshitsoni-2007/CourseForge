# CourseForge on Vercel

Create two Vercel projects from the same repository. Set the root directories to `frontend` (Next.js) and `backend` (FastAPI). Use stable production domains, without trailing slashes. Enable Fluid Compute. Do not use preview deployments with production credentials.

## PostgreSQL

Create a hosted PostgreSQL database (for example Neon). Both projects must use the same database, with TLS enabled. The database role needs permission to create schemas and tables. Use a pooled connection for runtime and a direct connection for migrations. Start with an empty cloud database unless you explicitly want to migrate local records.

## Frontend environment variables

| Name | Value |
| --- | --- |
| AUTH_DATABASE_URL | Cloud PostgreSQL URL, postgresql://... |
| BETTER_AUTH_URL | https://YOUR-FRONTEND.vercel.app |
| BETTER_AUTH_SECRET | Independent random secret, at least 32 characters |
| INTERNAL_API_URL | https://YOUR-BACKEND.vercel.app |
| CF_PROXY_SECRET | Shared random secret, at least 32 characters |
| GOOGLE_CLIENT_ID | Google OAuth client ID |
| GOOGLE_CLIENT_SECRET | Google OAuth client secret |

## Backend environment variables

| Name | Value |
| --- | --- |
| DATABASE_URL | Same database, postgresql+psycopg://... |
| AUTH_ISSUER | Same value as BETTER_AUTH_URL |
| AUTH_JWKS_URL | Frontend origin + /api/auth/jwks |
| CF_PROXY_SECRET | Exactly the same as frontend |
| CF_AI_ENCRYPTION_KEY | Fernet key generated below |
| YOUTUBE_API_KEY | Existing YouTube Data API key |

Generate two independent secrets with `python -c "import secrets; print(secrets.token_urlsafe(48))"` (run twice). Generate the encryption key using the backend virtual environment: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. Never commit these values or prefix them with NEXT_PUBLIC_.

## Initialize the cloud database before deployment

In a temporary PowerShell session, set AUTH_DATABASE_URL to the direct cloud URL and BETTER_AUTH_URL and BETTER_AUTH_SECRET to the production values. From frontend run `node --import tsx migrate-auth.ts`. Then set DATABASE_URL to the direct cloud URL with the postgresql+psycopg scheme and from backend run `.venv\Scripts\python.exe -m alembic upgrade head`. Close the temporary shell afterward. Do not replace your local configuration. Auth migrations must precede backend migrations.

## OAuth and deployment

Register the frontend origin and its `/api/auth/callback/google` URL in Google Cloud OAuth settings. Add your friends as test users if the consent screen is in testing mode. New users sign in using Google; email registration, verification emails and password reset are disabled. Legacy local identities remain blocked in production.

Deploy both projects with the environment variables above. The backend must be reachable by the frontend server (Vercel deployment protection must not block these requests). Application-level shared-secret and JWT checks protect the API. Direct anonymous API calls should return 403. Test Google login, playlist import, progress persistence, AI key configuration and account isolation. AI requests that exceed the proxy's 55-second timeout may need to be retried. Expired encrypted AI state is removed on subsequent settings writes, not by a scheduled cleanup job.
