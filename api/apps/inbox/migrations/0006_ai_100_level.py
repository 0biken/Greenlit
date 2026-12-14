from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("inbox", "0005_assigned_and_triage_levels"),
    ]

    operations = [
        migrations.AlterField(
            model_name="notification",
            name="level",
            field=models.CharField(
                choices=[
                    ("48h", "First"),
                    ("96h", "Second"),
                    ("critical", "Critical"),
                    ("digest", "Digest"),
                    ("ai_80", "Ai 80"),
                    ("ai_100", "Ai 100"),
                    ("assigned", "Assigned"),
                    ("triage", "Triage"),
                ],
                max_length=10,
            ),
        ),
    ]
