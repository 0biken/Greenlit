#!/usr/bin/env bash
# Render preDeployCommand:
#   1. Idempotently ensures the restricted `greenlit_app` role exists (NOBYPASSRLS) so
#      PostgreSQL row-level security is enforced at runtime (SEC §5).
#   2. Runs Django migrations as the owner role (`MIGRATION_DATABASE_URL`); they grant the app
#      role its table privileges, one table at a time.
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
        cur.execute("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = 'greenlit_app'")
        row = cur.fetchone()
        if row is None:
            cur.execute(
                sql.SQL(
                    "CREATE ROLE greenlit_app LOGIN PASSWORD {} "
                    "NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE"
                ).format(sql.Literal(app_password))
            )
        elif row[0]:
            raise SystemExit("greenlit_app can bypass row-level security; refusing to deploy.")
        else:
            # Only a superuser may restate SUPERUSER or BYPASSRLS, and a managed database
            # owner is not one, so change nothing but the login and password.
            cur.execute(
                sql.SQL("ALTER ROLE greenlit_app WITH LOGIN PASSWORD {}").format(
                    sql.Literal(app_password)
                )
            )
        cur.execute("SELECT current_database()")
        (db_name,) = cur.fetchone()
        cur.execute(sql.SQL("GRANT CONNECT ON DATABASE {} TO greenlit_app").format(sql.Identifier(db_name)))
        cur.execute("GRANT USAGE ON SCHEMA public TO greenlit_app")
        # Table privileges come only from the migrations, which grant each table exactly what the
        # app needs (append-only tables get SELECT, INSERT). No blanket or default grants here:
        # they would give the app UPDATE and DELETE on the audit logs (core 0020).
print("greenlit_app role ready.")
PY
fi

echo "Running migrations as owner role..."
DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py migrate --noinput
