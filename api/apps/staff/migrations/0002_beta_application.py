import uuid

import django.db.models.functions.text
from django.db import migrations, models

from apps.core.rls import APP_ROLE


class Migration(migrations.Migration):
    dependencies = [
        ("staff", "0001_initial"),
        # After the repair that drops blanket default grants, so this table never gets them.
        ("core", "0020_revoke_blanket_app_grants"),
    ]

    operations = [
        migrations.CreateModel(
            name="BetaApplication",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("name", models.CharField(max_length=120)),
                ("email", models.EmailField(max_length=254)),
                ("company", models.CharField(max_length=160)),
                (
                    "team_type",
                    models.CharField(
                        choices=[
                            ("agency", "Agency or studio"),
                            ("in_house", "In-house team"),
                            ("other", "Something else"),
                        ],
                        max_length=16,
                    ),
                ),
                ("note", models.TextField(blank=True, max_length=1000)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        django.db.models.functions.text.Lower("email"),
                        name="one_beta_application_per_email",
                    )
                ],
            },
        ),
        # No UPDATE: nobody edits an application. DELETE is how a removal request is met.
        migrations.RunSQL(
            f'GRANT SELECT, INSERT, DELETE ON "staff_betaapplication" TO {APP_ROLE};',
            f'REVOKE ALL PRIVILEGES ON "staff_betaapplication" FROM {APP_ROLE};',
        ),
    ]
