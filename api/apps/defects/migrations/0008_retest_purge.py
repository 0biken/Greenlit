from django.db import migrations

from apps.core.rls import APP_ROLE

# Retests stay append-only except for the nightly purge (decision 015): a row can only be deleted
# once its defect has been soft-deleted for 30 days. The trigger applies to every role.
ALLOW_PURGE = f"""
CREATE FUNCTION retest_delete_only_after_defect_expired() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM defects_defect
    WHERE id = OLD.defect_id AND deleted_at <= statement_timestamp() - interval '30 days'
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION
    'defects_retest is append-only: its defect has not been deleted for 30 days';
END $$;

CREATE TRIGGER defects_retest_delete_guard
  BEFORE DELETE ON defects_retest
  FOR EACH ROW EXECUTE FUNCTION retest_delete_only_after_defect_expired();

GRANT DELETE ON defects_retest TO {APP_ROLE}
"""

FORBID_PURGE = f"""
REVOKE DELETE ON defects_retest FROM {APP_ROLE};
DROP TRIGGER defects_retest_delete_guard ON defects_retest;
DROP FUNCTION retest_delete_only_after_defect_expired()
"""


class Migration(migrations.Migration):
    dependencies = [("defects", "0007_defect_merged_into_alter_defect_review_state")]

    operations = [migrations.RunSQL(ALLOW_PURGE, FORBID_PURGE)]
