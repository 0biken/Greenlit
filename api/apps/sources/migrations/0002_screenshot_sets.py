import django.db.models.deletion
import django.utils.timezone
import uuid
from django.db import migrations, models

from apps.core.rls import tenant_table_operations, validation_scope


class Migration(migrations.Migration):
    dependencies = [
        ("files", "0002_stored_file_security"),
        ("sources", "0001_initial"),
    ]

    operations = [
        validation_scope(),
        migrations.AddField(
            model_name="sourcedocument",
            name="test_data_confirmed",
            field=models.BooleanField(default=False),
        ),
        migrations.CreateModel(
            name="SourceScreenshot",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("org_id", models.UUIDField(db_index=True)),
                ("created_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("deleted_at", models.DateTimeField(blank=True, null=True)),
                ("position", models.PositiveSmallIntegerField()),
                ("title", models.CharField(max_length=200)),
                (
                    "created_by",
                    models.ForeignKey(
                        editable=False,
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to="core.user",
                    ),
                ),
                (
                    "document",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="screenshots",
                        to="sources.sourcedocument",
                    ),
                ),
                (
                    "file",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to="files.storedfile",
                    ),
                ),
            ],
            options={"abstract": False, "ordering": ["position"]},
        ),
        migrations.AddConstraint(
            model_name="sourcescreenshot",
            constraint=models.UniqueConstraint(
                fields=("document", "position"), name="source_screenshot_position_unique"
            ),
        ),
        migrations.AddConstraint(
            model_name="sourcescreenshot",
            constraint=models.UniqueConstraint(
                fields=("document", "file"), name="source_screenshot_file_unique"
            ),
        ),
        *tenant_table_operations(
            "sources_sourcescreenshot",
            same_org_refs=[
                ("document_id", "sources_sourcedocument"),
                ("file_id", "files_storedfile"),
            ],
        ),
    ]
