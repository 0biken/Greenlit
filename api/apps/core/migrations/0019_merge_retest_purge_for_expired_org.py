"""Join the two `0017` branches and let the expired-organisation purge erase retests.

`defects 0008` keeps retests append-only until their defect has been deleted for 30 days, which
also blocked `purge_expired_organisation` (0018) from erasing a whole expired organisation whose
defects were still live. The retest guard now lets a delete through during that purge, the same
exemption 0018 gives the plan and report triggers.

The purge function also stops trusting its caller's cutoff: it never erases an organisation
deleted less than 30 days ago, whatever `cutoff` it is given.
"""

import importlib

from django.db import migrations

_purge_fn = importlib.import_module("apps.core.migrations.0018_expired_org_purge_fn")
_ORIGINAL_PURGE_FN = _purge_fn.FORWARD_SQL[
    _purge_fn.FORWARD_SQL.index("CREATE OR REPLACE FUNCTION purge_expired_organisation") :
]
_CALLER_CUTOFF = "WHERE id = target_org AND deleted_at IS NOT NULL AND deleted_at <= cutoff"
_DB_CUTOFF = (
    "WHERE id = target_org AND deleted_at IS NOT NULL\n"
    "      AND deleted_at <= LEAST(cutoff, statement_timestamp() - interval '30 days')"
)
assert _CALLER_CUTOFF in _ORIGINAL_PURGE_FN
_ENFORCED_PURGE_FN = _ORIGINAL_PURGE_FN.replace(_CALLER_CUTOFF, _DB_CUTOFF)

RETEST_GUARD = """
CREATE OR REPLACE FUNCTION retest_delete_only_after_defect_expired()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.purging_expired_org', true) = OLD.org_id::text
     AND EXISTS (SELECT 1 FROM core_organisation WHERE id = OLD.org_id AND deleted_at IS NOT NULL) THEN
    RETURN OLD;
  END IF;
  IF EXISTS (
    SELECT 1 FROM defects_defect
    WHERE id = OLD.defect_id AND deleted_at <= statement_timestamp() - interval '30 days'
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION
    'defects_retest is append-only: its defect has not been deleted for 30 days';
END $$;
"""

RETEST_GUARD_BEFORE = """
CREATE OR REPLACE FUNCTION retest_delete_only_after_defect_expired()
RETURNS trigger LANGUAGE plpgsql AS $$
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
"""


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0017_membership_own_rows_only_without_org"),
        ("core", "0018_expired_org_purge_fn"),
        ("defects", "0008_retest_purge"),
    ]

    operations = [
        migrations.RunSQL(RETEST_GUARD, RETEST_GUARD_BEFORE),
        migrations.RunSQL(_ENFORCED_PURGE_FN, _ORIGINAL_PURGE_FN),
    ]

