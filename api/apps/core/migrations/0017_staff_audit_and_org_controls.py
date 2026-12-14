import uuid

import django.core.serializers.json
import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models

from apps.core.rls import APP_ROLE

STAFF_AUDIT_APPEND_ONLY = """
CREATE TRIGGER core_staffauditevent_append_only
  BEFORE UPDATE OR DELETE ON core_staffauditevent
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
"""

DROP_STAFF_AUDIT_APPEND_ONLY = """
DROP TRIGGER IF EXISTS core_staffauditevent_append_only ON core_staffauditevent;
"""


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0016_email_delivery_state"),
    ]

    operations = [
        migrations.AddField(
            model_name="organisation",
            name="ai_enabled",
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name="organisation",
            name="is_comped",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="organisation",
            name="storage_limit_bytes",
            field=models.BigIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="organisation",
            name="suspended_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.CreateModel(
            name="StaffAuditEvent",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("action", models.CharField(max_length=100)),
                ("target_type", models.CharField(max_length=100)),
                ("target_id", models.CharField(max_length=100)),
                ("target_org_id", models.UUIDField(blank=True, db_index=True, null=True)),
                ("reason", models.CharField(blank=True, max_length=500)),
                (
                    "before",
                    models.JSONField(
                        blank=True,
                        default=dict,
                        encoder=django.core.serializers.json.DjangoJSONEncoder,
                    ),
                ),
                (
                    "after",
                    models.JSONField(
                        blank=True,
                        default=dict,
                        encoder=django.core.serializers.json.DjangoJSONEncoder,
                    ),
                ),
                ("at", models.DateTimeField(default=django.utils.timezone.now)),
                (
                    "actor",
                    models.ForeignKey(
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "indexes": [
                    models.Index(
                        fields=["target_type", "target_id", "at"],
                        name="core_staffa_target__00cf0b_idx",
                    ),
                    models.Index(fields=["at"], name="core_staffa_at_1895c3_idx"),
                ],
            },
        ),
        migrations.RunSQL(
            f'GRANT SELECT, INSERT ON "core_staffauditevent" TO {APP_ROLE};',
            f'REVOKE ALL PRIVILEGES ON "core_staffauditevent" FROM {APP_ROLE};',
        ),
        migrations.RunSQL(STAFF_AUDIT_APPEND_ONLY, DROP_STAFF_AUDIT_APPEND_ONLY),
    ]
