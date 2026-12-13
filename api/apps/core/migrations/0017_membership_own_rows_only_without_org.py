from django.db import migrations

# Migration 0003 let a user read their own memberships at any time, so inside one organisation a
# query without an `org_id` filter also returned their memberships elsewhere. That exception is
# only needed before an organisation is chosen. The organisation policy reads memberships through
# this one, so inside a scope it now shows only that organisation too. Writes are unchanged.
TIGHTEN = """
ALTER POLICY tenant_isolation ON core_membership USING (
  org_id = app_current_org_or_null()
  OR (app_current_org_or_null() IS NULL AND user_id = app_current_user())
)
"""


class Migration(migrations.Migration):
    dependencies = [("core", "0016_email_delivery_state")]

    # Migrating backwards keeps the tighter policy: undoing this never widens what can be read.
    operations = [migrations.RunSQL(TIGHTEN, migrations.RunSQL.noop)]
