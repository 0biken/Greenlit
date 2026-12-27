#!/usr/bin/env bash
# Alerts if Celery beat has not completed a `reminders` job in the last 60 minutes (P0-1 / M9-05).
# Schedule via cron every 15 minutes on the VPS:
#   */15 * * * * /opt/greenlit/docker/production/check-beat.sh
set -euo pipefail

COMPOSE_FILE="${COMPOSE_FILE:-/opt/greenlit/docker/production/docker-compose.prod.yml}"
ENV_FILE="${GREENLIT_ENV_FILE:-/etc/greenlit/.env}"
MAX_AGE_MINUTES="${MAX_AGE_MINUTES:-60}"

DB=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db)
# shellcheck source=docker/production/db-superuser.sh
source "$(dirname "$0")/db-superuser.sh"
SUPERUSER="$(db_superuser "${DB[@]}")"

RECENT_COUNT="$(
  "${DB[@]}" psql -U "$SUPERUSER" -d greenlit -tAc \
    "SELECT COUNT(*) FROM core_job WHERE kind = 'reminders' AND state = 'succeeded' AND finished_at >= NOW() - INTERVAL '${MAX_AGE_MINUTES} minutes';"
)"

if [ "${RECENT_COUNT:-0}" -lt 1 ]; then
  MESSAGE="ALERT: Greenlit Celery beat has no succeeded reminders job in the last ${MAX_AGE_MINUTES} minutes."
  echo "$MESSAGE" >&2
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    curl -fsS -X POST -H "Content-Type: application/json" \
      -d "{\"text\": \"${MESSAGE}\"}" "$ALERT_WEBHOOK_URL" || true
  fi
  exit 1
fi
