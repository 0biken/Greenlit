import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

from apps.core.rls import APP_ROLE

DECISION_COLUMNS = "status, decided_at, decided_by_id, target_org_id"


class Migration(migrations.Migration):
    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("staff", "0002_beta_application"),
    ]

    operations = [
        migrations.AddField(
            model_name="betaapplication",
            name="status",
            field=models.CharField(
                choices=[
                    ("waiting", "Waiting"),
                    ("accepted", "Accepted"),
                    ("declined", "Declined"),
                ],
                db_default="waiting",
                db_index=True,
                default="waiting",
                max_length=16,
            ),
        ),
        migrations.AddField(
            model_name="betaapplication",
            name="decided_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="betaapplication",
            name="decided_by",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="betaapplication",
            name="target_org_id",
            field=models.UUIDField(blank=True, null=True),
        ),
        # The decision only: what the applicant wrote stays out of reach of the running app.
        migrations.RunSQL(
            f'GRANT UPDATE ({DECISION_COLUMNS}) ON "staff_betaapplication" TO {APP_ROLE};',
            f'REVOKE UPDATE ({DECISION_COLUMNS}) ON "staff_betaapplication" FROM {APP_ROLE};',
        ),
    ]
