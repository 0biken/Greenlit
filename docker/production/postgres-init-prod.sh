#!/usr/bin/env bash
# Initializes the restricted greenlit_app role on first Postgres boot.
# Runs as POSTGRES_USER (greenlit_owner). The running app connects ONLY as greenlit_app
# so PostgreSQL row-level security is enforced (SEC §5).
set -euo pipefail

if [ -z "${POSTGRES_APP_PASSWORD:-}" ]; then
  echo "POSTGRES_APP_PASSWORD must be set before initializing the database." >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$POSTGRES_APP_PASSWORD" <<'SQL'
CREATE ROLE greenlit_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE greenlit TO greenlit_app;
GRANT USAGE ON SCHEMA public TO greenlit_app;
-- No default privileges: each migration grants the app role exactly what it needs on its own
-- tables (append-only tables get SELECT, INSERT only). Defaults would hand it everything.
GRANT greenlit_app TO greenlit_owner;
SQL
