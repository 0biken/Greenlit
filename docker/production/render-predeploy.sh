#!/usr/bin/env bash
# Render preDeployCommand:
#   1. Idempotently ensures the restricted `greenlit_app` role exists (NOBYPASSRLS) so
#      PostgreSQL row-level security is enforced at runtime (SEC §5).
#   2. Runs Django migrations as the owner role (`MIGRATION_DATABASE_URL`).
#
# Required env vars on the Render web service:
#   MIGRATION_DATABASE_URL   Owner Postgres URL (wired from Render Postgres `greenlit-db`)
#   POSTGRES_APP_PASSWORD    Strong random password for the `greenlit_app` role
set -euo pipefail

if [ -z "${MIGRATION_DATABASE_URL:-}" ]; then
  echo "MIGRATION_DATABASE_URL is not set; skipping role bootstrap and running migrate with DATABASE_URL." >&2
  python manage.py migrate --noinput
  exit 0
fi

if [ -n "${POSTGRES_APP_PASSWORD:-}" ]; then
  echo "Ensuring restricted greenlit_app Postgres role exists..."
  python - <<'PY'
import os
import psycopg
from psycopg import sql

owner_url = os.environ["MIGRATION_DATABASE_URL"]
app_password = os.environ["POSTGRES_APP_PASSWORD"]

with psycopg.connect(owner_url, autocommit=True) as conn:
    with conn.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = 'greenlit_app'")
        exists = cur.fetchone() is not None
        if not exists:
            cur.execute(
                sql.SQL(
                    "CREATE ROLE greenlit_app LOGIN PASSWORD {} "
                    "NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE"
                ).format(sql.Literal(app_password))
            )
        else:
            cur.execute(
                sql.SQL(
                    "ALTER ROLE greenlit_app WITH LOGIN PASSWORD {} "
                    "NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE"
                ).format(sql.Literal(app_password))
            )
        cur.execute("SELECT current_database(), current_user")
        db_name, owner_role = cur.fetchone()
        cur.execute(sql.SQL("GRANT CONNECT ON DATABASE {} TO greenlit_app").format(sql.Identifier(db_name)))
        cur.execute("GRANT USAGE ON SCHEMA public TO greenlit_app")
        cur.execute(
            sql.SQL(
                "ALTER DEFAULT PRIVILEGES FOR ROLE {} IN SCHEMA public "
                "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO greenlit_app"
            ).format(sql.Identifier(owner_role))
        )
        cur.execute(
            sql.SQL(
                "ALTER DEFAULT PRIVILEGES FOR ROLE {} IN SCHEMA public "
                "GRANT USAGE, SELECT ON SEQUENCES TO greenlit_app"
            ).format(sql.Identifier(owner_role))
        )
        cur.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO greenlit_app")
        cur.execute("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO greenlit_app")
print("greenlit_app role ready.")
PY
fi

echo "Running migrations as owner role..."
DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py migrate --noinput
