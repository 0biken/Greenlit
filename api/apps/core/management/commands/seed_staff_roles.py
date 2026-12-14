"""Create or confirm the internal operator role groups (`ops`, `billing`, `readonly`).

Run with the ``greenlit_owner`` role (``auth_group`` is read-only for ``greenlit_app``).
Safe to run repeatedly (idempotent).
"""

from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand

STAFF_GROUPS: tuple[str, ...] = ("ops", "billing", "readonly")


class Command(BaseCommand):
    help = "Idempotently seed the internal staff role groups (ops, billing, readonly)."

    def handle(self, *args, **options):
        created_count = 0
        existing_count = 0
        for name in STAFF_GROUPS:
            _, created = Group.objects.get_or_create(name=name)
            if created:
                created_count += 1
            else:
                existing_count += 1
        self.stdout.write(
            self.style.SUCCESS(
                f"Staff groups ready ({created_count} created, {existing_count} existing): "
                f"{', '.join(STAFF_GROUPS)}"
            )
        )
