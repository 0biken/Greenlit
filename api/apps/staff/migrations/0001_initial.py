import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

from apps.core.rls import APP_ROLE


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="OrgFeatureFlag",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("target_org_id", models.UUIDField(db_index=True)),
                ("flag", models.CharField(max_length=32)),
                ("enabled", models.BooleanField()),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "updated_by",
                    models.ForeignKey(
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=("target_org_id", "flag"), name="one_flag_override_per_org"
                    )
                ],
            },
        ),
        migrations.CreateModel(
            name="OrgUsageRollup",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("target_org_id", models.UUIDField(db_index=True)),
                ("period_month", models.CharField(max_length=7)),
                ("tokens_in", models.BigIntegerField(default=0)),
                ("tokens_out", models.BigIntegerField(default=0)),
                ("cost_usd", models.DecimalField(decimal_places=6, default=0, max_digits=12)),
                ("call_count", models.PositiveIntegerField(default=0)),
                ("failed_count", models.PositiveIntegerField(default=0)),
                ("storage_bytes", models.BigIntegerField(default=0)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=("target_org_id", "period_month"), name="one_rollup_per_org_month"
                    )
                ],
            },
        ),
        migrations.RunSQL(
            f'GRANT SELECT, INSERT, UPDATE, DELETE ON "staff_orgfeatureflag" TO {APP_ROLE}; '
            f'GRANT SELECT, INSERT, UPDATE, DELETE ON "staff_orgusagerollup" TO {APP_ROLE};',
            f'REVOKE ALL PRIVILEGES ON "staff_orgfeatureflag" FROM {APP_ROLE}; '
            f'REVOKE ALL PRIVILEGES ON "staff_orgusagerollup" FROM {APP_ROLE};',
        ),
    ]
