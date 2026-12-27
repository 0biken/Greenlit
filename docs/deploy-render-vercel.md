# Deploying Greenlit on Render (Backend + Postgres + Redis) + Vercel (Frontend)

Turnkey guide for hosting Greenlit with **Render** (API, Celery worker, Celery beat, Managed PostgreSQL 18, Redis) and **Vercel** (React SPA + same-origin proxy).

## 1. Backend on Render (`render.yaml`)

1. In Render, click **New → Blueprint** and connect `github.com/0biken/Greenlit`.
2. Render reads [render.yaml](../render.yaml) and provisions:
   - **`greenlit-db`** — Managed PostgreSQL 18 (owner role: `greenlit_owner`)
   - **`greenlit-redis`** — Managed Redis (Celery broker + rate-limit cache)
   - **`greenlit-api`** — Django/Gunicorn web service (built from `docker/production/Dockerfile.api`)
   - **`greenlit-worker`** — Celery async worker
   - **`greenlit-clamav`** — ClamAV malware scanner, private to the other services. It needs a 2 GB plan, which Render charges for. Uploads stay in "scanning" until it is up.
   - **`greenlit-beat`** — Celery scheduled jobs (reminders, digest, stale check, nightly 30-day purge)
3. Fill the `sync: false` credentials in Render's Blueprint prompt / Environment Groups:
   - **`POSTGRES_APP_PASSWORD`**: strong random password (avoid `@`, `:`, `/`, `?`).
   - **`DATABASE_URL`**: copy `greenlit-db`'s **Internal Database URL**, then replace `greenlit_owner:<owner-pass>` with `greenlit_app:<POSTGRES_APP_PASSWORD>`.
     - On every deploy, `preDeployCommand` (`docker/production/render-predeploy.sh`) automatically creates/updates the restricted `greenlit_app` role (`NOBYPASSRLS`) and runs `manage.py migrate` as `greenlit_owner`, while the running API/worker/beat connect **only** as `greenlit_app` so PostgreSQL Row-Level Security is strictly enforced.
   - **`FIELD_ENCRYPTION_KEYS`**: generate with `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`.
   - **`DJANGO_ALLOWED_HOSTS`**: your Vercel custom domain + your Render hostname (e.g. `app.your-domain.com,greenlit-api.onrender.com`).
   - **`CSRF_TRUSTED_ORIGINS`** and **`FRONTEND_URL`**: `https://app.your-domain.com` (your Vercel domain).
   - **Brevo**: `BREVO_API_KEY`, `BREVO_WEBHOOK_SECRET` (`username:password`), `DEFAULT_FROM_EMAIL`.
   - **Gemini**: `GEMINI_API_KEY` (`GEMINI_MODEL=gemini-flash-latest`).
   - **Object Storage (Cloudflare R2 or AWS S3)**: `FILE_STORAGE_BUCKET`, `FILE_STORAGE_ENDPOINT`, `FILE_STORAGE_REGION`, `FILE_STORAGE_ACCESS_KEY`, `FILE_STORAGE_SECRET_KEY`. Add the CORS rule from [files.md](files.md) to the bucket, and check that `web/vercel.json` allows its address.
   - **Sentry**: `SENTRY_DSN`.

> **Tip**: Put shared env vars (`DJANGO_SECRET_KEY`, `FIELD_ENCRYPTION_KEYS`, `DATABASE_URL`, Brevo, Gemini, S3, Sentry) in a Render **Environment Group** attached to `greenlit-api`, `greenlit-worker`, and `greenlit-beat` so you only fill them once.

## 2. Frontend on Vercel (`web/vercel.json`)

1. In Vercel, import `github.com/0biken/Greenlit` and set **Root Directory** to **`web`**.
2. If your Render web service hostname is not `greenlit-api.onrender.com`, update the destination URL in [web/vercel.json](../web/vercel.json).
3. Deploy and attach your custom domain (e.g. `app.your-domain.com`).
4. Because `web/vercel.json` proxies `/api/*`, `/_allauth/*`, `/accounts/*`, `/anymail/*`, `/admin/*`, and `/static/*` through Vercel to Render, the browser stays **same-origin** — `HttpOnly; Secure; SameSite=Lax` session cookies and CSRF work with zero CORS configuration.

## 3. Brevo DNS, webhook & live checks

1. Authenticate your sending domain in Brevo (**SPF**, **DKIM**, **DMARC**) and disable open/click tracking.
2. Point Brevo's transactional webhook to:
   `https://<username>:<password>@<your-vercel-domain>/anymail/brevo/tracking/`
   subscribed to **bounce**, **rejection**, and **complaint** events.
3. Verify:
   - `https://<your-vercel-domain>/api/health/` returns `{"status":"ok"}`.
   - Run **Actions → Live AI Check (Gemini)** with `GEMINI_API_KEY` set in GitHub Secrets.
   - Check headers on `securityheaders.com` (target: **A+**).
   - Optional demo org: open Render Shell on `greenlit-api` and run `DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py seed_demo`.
4. Make yourself the first operator and reach `/staff` and `/admin/`: see [staff-access.md](staff-access.md).

## 4. Moving an existing deployment from Railway

Keep Railway running until step 6.

1. Create the Blueprint. Copy `DJANGO_SECRET_KEY` and `FIELD_ENCRYPTION_KEYS` from the Railway API service exactly; new values sign everyone out and make stored authenticator secrets unreadable. Keep the same file storage settings so uploads do not move.
2. Suspend `greenlit-api`, `greenlit-worker` and `greenlit-beat` on Render once the first deploy has succeeded.
3. Stop writes on Railway: remove the running deployments of its API, worker and beat.
4. Give the Railway database a temporary TCP proxy, then copy it:
   ```bash
   pg_dump -Fc "$RAILWAY_DB_URL" -f greenlit.dump
   pg_restore --clean --if-exists --no-owner --exit-on-error --single-transaction \
     -d "$RENDER_EXTERNAL_DB_URL" greenlit.dump
   ```
   Use PostgreSQL 18 client tools. Rehearse this once before the real move.
5. Resume the Render services. Point every `destination` in `web/vercel.json` at the Render hostname and deploy the frontend.
6. Check sign-in, an upload and an email. Then remove the Railway TCP proxy and, when you are sure, the Railway services.

Jobs still queued in Railway's Redis are not copied. Let the worker drain before step 3.
