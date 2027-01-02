"""Row-level security for logos and photos, and their place in the expired-organisation purge.

The purge function is the one from core 0019 with `files_identityimage` added to the tables it
empties; without that, an erased organisation would leave people's photos behind.
"""

import importlib

from django.db import migrations

from apps.core.rls import tenant_table_operations

_0019 = importlib.import_module(
    "apps.core.migrations.0019_merge_retest_purge_for_expired_org"
)
_BEFORE = _0019._ENFORCED_PURGE_FN
_TABLE = "    'files_storedfile',\n"
assert _BEFORE.count(_TABLE) == 1
_AFTER = _BEFORE.replace(_TABLE, _TABLE + "    'files_identityimage',\n")


class Migration(migrations.Migration):
    dependencies = [
        ("files", "0003_identity_image"),
        ("core", "0021_expired_project_purge_fn"),
    ]

    operations = [
        *tenant_table_operations("files_identityimage"),
        migrations.RunSQL(_AFTER, _BEFORE),
    ]
