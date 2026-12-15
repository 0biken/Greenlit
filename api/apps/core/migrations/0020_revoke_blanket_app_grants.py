"""Take back what blanket and default grants gave the app role beyond the migrations' own grants.

`docker/postgres-init.sql`, `postgres-init-prod.sh` and `render-predeploy.sh` used to give
`greenlit_app` SELECT, INSERT, UPDATE and DELETE on every table, by default privileges and by
`GRANT ... ON ALL TABLES`. GRANT only ever adds, so the narrower grants the migrations make
(append-only audit logs, read-only framework tables, no writes to `django_migrations`) were
silently widened on any database set up that way. Those scripts no longer grant anything on
tables; this migration brings existing databases back to what the migrations intend, which is
what a test database (never given defaults) has always had.

Every statement is a no-op on a database that never had the extra rights.
"""

from django.db import migrations

from apps.core.rls import APP_ROLE

# table -> privileges the app role must not hold (everything beyond its migration grant)
EXCESS = {
    # Append-only: only SELECT, INSERT (and DELETE on retests, for the purge).
    "core_auditevent": "UPDATE, DELETE, TRUNCATE",
    "core_staffauditevent": "UPDATE, DELETE, TRUNCATE",
    "reports_signoff": "UPDATE, DELETE, TRUNCATE",
    "defects_retest": "UPDATE, TRUNCATE",
    # Accounts are anonymised, never deleted, by the app.
    "core_user": "DELETE, TRUNCATE",
    # Read-only framework tables (core 0004).
    "auth_group": "INSERT, UPDATE, DELETE, TRUNCATE",
    "auth_group_permissions": "INSERT, UPDATE, DELETE, TRUNCATE",
    "auth_permission": "INSERT, UPDATE, DELETE, TRUNCATE",
    "django_content_type": "INSERT, UPDATE, DELETE, TRUNCATE",
    "django_site": "INSERT, UPDATE, DELETE, TRUNCATE",
    "socialaccount_socialapp": "INSERT, UPDATE, DELETE, TRUNCATE",
    "socialaccount_socialapp_sites": "INSERT, UPDATE, DELETE, TRUNCATE",
    # Read-only: `runserver` lists applied migrations at start-up; nothing may write them.
    "django_migrations": "INSERT, UPDATE, DELETE, TRUNCATE",
    # Never granted on purpose (core 0004): admin edits go to StaffAuditEvent instead.
    "django_admin_log": "ALL PRIVILEGES",
}


def _revoke(table: str, privileges: str) -> str:
    # A table may not exist on every database (for example without the admin app).
    return (
        f"DO $$ BEGIN IF to_regclass('public.{table}') IS NOT NULL THEN "
        f'EXECUTE \'REVOKE {privileges} ON "{table}" FROM {APP_ROLE}\'; END IF; END $$'
    )


FORWARD = "; ".join(
    [
        # Default privileges belong to the role that set them; migrations run as that owner role.
        f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM {APP_ROLE}",
        f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM {APP_ROLE}",
        # Tables use identity columns, which need no sequence privilege of their own.
        f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {APP_ROLE}",
        *(_revoke(table, privileges) for table, privileges in EXCESS.items()),
        # The dev server reads this to warn about unapplied migrations; it holds only names.
        f'GRANT SELECT ON "django_migrations" TO {APP_ROLE}',
    ]
)


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0019_merge_retest_purge_for_expired_org"),
        ("defects", "0008_retest_purge"),
        ("reports", "0005_report_drafts"),
    ]

    # Not reversed: putting the excess rights back would only reopen the hole.
    operations = [migrations.RunSQL(FORWARD, migrations.RunSQL.noop)]
