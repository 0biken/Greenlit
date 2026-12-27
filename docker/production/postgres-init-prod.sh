#!/usr/bin/env bash
# Creates Greenlit's two database roles on the first Postgres boot. Runs as the superuser.
#
#   greenlit_owner  owns the tables and runs migrations
#   greenlit_app    what the running app connects as
#
# Neither is a superuser and neither may bypass row-level security, so PostgreSQL enforces it for
# both (SEC §5).
set -euo pipefail

for name in POSTGRES_OWNER_PASSWORD POSTGRES_APP_PASSWORD; do
  if [ -z "${!name:-}" ]; then
    echo "$name must be set before initializing the database." >&2
    exit 1
  fi
done

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v db="$POSTGRES_DB" \
  -v owner_password="$POSTGRES_OWNER_PASSWORD" \
  -v app_password="$POSTGRES_APP_PASSWORD" <<'SQL'
CREATE ROLE greenlit_owner LOGIN PASSWORD :'owner_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
ALTER DATABASE :"db" OWNER TO greenlit_owner;
CREATE ROLE greenlit_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE :"db" TO greenlit_app;
GRANT USAGE ON SCHEMA public TO greenlit_app;
-- No default privileges: each migration grants the app role exactly what it needs on its own
-- tables (append-only tables get SELECT, INSERT only). Defaults would hand it everything.
GRANT greenlit_app TO greenlit_owner;
SQL
