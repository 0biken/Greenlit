#!/usr/bin/env bash
# Nightly PostgreSQL backup + optional off-box sync with 30-day retention (P0-1 / M9-06).
# Schedule via cron on the VPS:
#   0 2 * * * /opt/greenlit/docker/production/backup.sh >> /var/log/greenlit-backup.log 2>&1
set -euo pipefail

COMPOSE_FILE="${COMPOSE_FILE:-/opt/greenlit/docker/production/docker-compose.prod.yml}"
ENV_FILE="${GREENLIT_ENV_FILE:-/etc/greenlit/.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/greenlit}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

DUMP_PATH="${BACKUP_DIR}/greenlit-${STAMP}.dump"
echo "[$(date -u +%FT%TZ)] Starting pg_dump -> ${DUMP_PATH}"

DB=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db)
# shellcheck source=docker/production/db-superuser.sh
source "$(dirname "$0")/db-superuser.sh"
SUPERUSER="$(db_superuser "${DB[@]}")"
"${DB[@]}" pg_dump -U "$SUPERUSER" -d greenlit -Fc > "$DUMP_PATH"

chmod 600 "$DUMP_PATH"
echo "[$(date -u +%FT%TZ)] Dump complete ($(du -h "$DUMP_PATH" | cut -f1))"

# Optional off-box sync (set BACKUP_RCLONE_TARGET, e.g. "r2:greenlit-backups/db").
if [ -n "${BACKUP_RCLONE_TARGET:-}" ] && command -v rclone >/dev/null 2>&1; then
  echo "[$(date -u +%FT%TZ)] Syncing to ${BACKUP_RCLONE_TARGET}"
  rclone copy "$DUMP_PATH" "$BACKUP_RCLONE_TARGET"
fi

# Prune local backups older than RETENTION_DAYS.
find "$BACKUP_DIR" -name "greenlit-*.dump" -type f -mtime "+${RETENTION_DAYS}" -delete
echo "[$(date -u +%FT%TZ)] Backup finished."
