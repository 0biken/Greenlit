# Deploying Greenlit to a VPS (P0-1 & P0-2)

Production deployment runbook for hosting Greenlit on a single Ubuntu 24.04 LTS VPS with Docker Compose, automatic TLS via Caddy, Brevo transactional email, and live Gemini AI.

## 1. VPS sizing and firewall

- **Recommended**: 4 vCPU, 8 GB RAM, Ubuntu 24.04 LTS (ClamAV uses ~1.5 GB RAM).
- **Minimal demo**: 4 GB RAM without the `clamav` profile (`MALWARE_SCANNER=stub`).
- **Firewall**: open **80**, **443**, and **22** (SSH keys only). PostgreSQL, Redis, MinIO, and ClamAV are bound only to the internal Docker network.

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
```

## 2. Credentials checklist (fill once)

Copy [docker/production/.env.production.example](../docker/production/.env.production.example) to `/etc/greenlit/.env` on the VPS (`chmod 600`, owned by `root`, never committed to git):

```bash
sudo mkdir -p /etc/greenlit
sudo cp /opt/greenlit/docker/production/.env.production.example /etc/greenlit/.env
sudo chmod 600 /etc/greenlit/.env
```

Fill in these credentials:

| Area | Variables to fill | Where to get them |
| --- | --- | --- |
| **Domain** | `APP_DOMAIN`, `DJANGO_ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, `FRONTEND_URL` | Point DNS A/AAAA record to the VPS IP |
| **Private beta** | `BETA_INVITE_ONLY` | On by default in production: only an invitation leads to a new organisation. Set `false` to let anyone create one |
| **Django / MFA** | `DJANGO_SECRET_KEY`, `FIELD_ENCRYPTION_KEYS` | Generate locally with Python (`secrets` / `Fernet.generate_key()`) |
| **PostgreSQL** | `POSTGRES_SUPERUSER_PASSWORD`, `POSTGRES_OWNER_PASSWORD`, `POSTGRES_APP_PASSWORD` | Generate three distinct random passwords |
| **Brevo (P0-2)** | `BREVO_API_KEY`, `BREVO_WEBHOOK_SECRET`, `DEFAULT_FROM_EMAIL` | Brevo dashboard -> SMTP & API -> API Keys |
| **Gemini AI (P1-1)** | `GEMINI_API_KEY`, `GEMINI_MODEL` | Google AI Studio / Vertex API key |
| **Object Storage** | `FILE_STORAGE_BUCKET`, `FILE_STORAGE_ENDPOINT`, `FILE_STORAGE_ORIGIN`, `FILE_STORAGE_REGION`, `FILE_STORAGE_ACCESS_KEY`, `FILE_STORAGE_SECRET_KEY` | S3 / Cloudflare R2, with the CORS rule in [files.md](files.md) |
| **Sentry** | `SENTRY_DSN`, `SENTRY_ENVIRONMENT=demo` | Sentry project settings |
| **Google OAuth** *(optional)* | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console OAuth client |

### GitHub Actions secrets (for one-click deploy & live AI check)

In **Settings -> Environments -> `demo`** (or `staging` / `production`), add:
- `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, `APP_DOMAIN`
- Optional environment variables: `VPS_DEPLOY_PATH` (`/opt/greenlit`), `VPS_ENV_FILE` (`/etc/greenlit/.env`), `COMPOSE_PROFILES` (`clamav` or `clamav,local-minio`)

In **Settings -> Secrets -> Actions**, add:
- `GEMINI_API_KEY` (used by **Actions -> Live AI Check (Gemini)**)

## 3. Brevo DNS and webhook setup (P0-2)

Brevo is already integrated in `api/config/settings/production.py` via `django-anymail[brevo]`. Before going live:

1. Authenticate your sending domain in Brevo (**SPF**, **DKIM**, and **DMARC** DNS records).
2. Disable open and click tracking in Brevo's account settings (decision record 009).
3. Configure Brevo's transactional tracking webhook to call:
   `https://<username>:<password>@<APP_DOMAIN>/anymail/brevo/tracking/`
   where `<username>:<password>` matches `BREVO_WEBHOOK_SECRET`, subscribed to **bounce**, **rejection**, and **complaint** events.

## 4. Build, migrate, and start

Always run migrations as `greenlit_owner` via the one-off `migrate` service. The running `api`, `worker`, and `beat` services connect only as `greenlit_app` so PostgreSQL row-level security is enforced.

```bash
cd /opt/greenlit

# Add --profile clamav (8 GB VPS) and/or --profile local-minio if not using R2/S3
COMPOSE="docker compose --env-file /etc/greenlit/.env -f docker/production/docker-compose.prod.yml --profile clamav"

# 1. Build images
GREENLIT_ENV_FILE=/etc/greenlit/.env $COMPOSE build

# 2. Start database and Redis
GREENLIT_ENV_FILE=/etc/greenlit/.env $COMPOSE up -d db redis

# 3. Run migrations as greenlit_owner
GREENLIT_ENV_FILE=/etc/greenlit/.env $COMPOSE run --rm migrate python manage.py migrate --noinput

# 4. (Optional, demo only) Seed the demo organisation
GREENLIT_ENV_FILE=/etc/greenlit/.env $COMPOSE run --rm migrate python manage.py seed_demo

# 5. Start web proxy, API, worker, and beat
GREENLIT_ENV_FILE=/etc/greenlit/.env $COMPOSE up -d
```

Verify:
- `curl -fsS https://<APP_DOMAIN>/api/health/` returns `{"status":"ok"}`.
- Check headers on `securityheaders.com` (target: **A+**).

## 5. Roll back

```bash
cd /opt/greenlit
git checkout <previous-good-commit>
GREENLIT_ENV_FILE=/etc/greenlit/.env $COMPOSE build
GREENLIT_ENV_FILE=/etc/greenlit/.env $COMPOSE up -d
```

If a release included a destructive migration, restore the pre-deploy database dump first (see section 6).

## 6. Backups, restore test, and monitoring

Install the cron jobs on the VPS:

```cron
# Nightly PostgreSQL backup (30-day retention; set BACKUP_RCLONE_TARGET for off-box sync)
0 2 * * * /opt/greenlit/docker/production/backup.sh >> /var/log/greenlit-backup.log 2>&1

# Alert if Celery beat stops running reminders for > 60 minutes (set ALERT_WEBHOOK_URL)
*/15 * * * * /opt/greenlit/docker/production/check-beat.sh >> /var/log/greenlit-beat-check.log 2>&1
```

Restore test (M9-06):

```bash
docker compose --env-file /etc/greenlit/.env -f docker/production/docker-compose.prod.yml \
  exec -T db pg_restore -U postgres -d greenlit --clean --if-exists < /var/backups/greenlit/greenlit-<stamp>.dump
```

Dumps and restores run as the superuser: row-level security is forced, so not even the owner can read every organisation's rows.

## 7. Staff access

To create operators and reach the Admin Portal (`/staff`) and Django admin (`/admin/`), see [staff-access.md](staff-access.md).

## 8. A database made before the roles were separated

Until December 2026 the first start made `greenlit_owner` the database superuser, and superusers skip row-level security. The app itself was not affected, because it connects as `greenlit_app`. Migrations and the purge functions, which run as the owner, were. Check yours:

```bash
$COMPOSE exec db psql -U greenlit_owner -d greenlit -tAc "SELECT rolsuper FROM pg_roles WHERE rolname = 'greenlit_owner'"
```

If it prints `t`, move to a new volume. Postgres does not let its first superuser be demoted. Plan for a few minutes of downtime, and keep the old volume until the new one has been checked.

```bash
cd /opt/greenlit
docker/production/backup.sh                                     # 1. note the dump it writes
$COMPOSE down                                                   # 2. stop everything; volumes stay
docker volume ls | grep db-data                                 # 3. find the old volume's name
docker volume create greenlit-db-old
docker run --rm -v <old-volume>:/from -v greenlit-db-old:/to alpine cp -a /from/. /to/
docker volume rm <old-volume>                                   # only once the copy is there
$COMPOSE up -d db                                               # 4. a new volume, with the new roles
$COMPOSE exec -T db pg_restore -U postgres -d greenlit < /var/backups/greenlit/greenlit-<stamp>.dump
$COMPOSE run --rm migrate python manage.py migrate --check      # 5. nothing left to apply
$COMPOSE up -d
```

`$COMPOSE` and `GREENLIT_ENV_FILE` are as in section 4. Set `POSTGRES_SUPERUSER_PASSWORD` in `/etc/greenlit/.env` first.
