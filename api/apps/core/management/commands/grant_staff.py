"""Give an existing account a staff role, or take it away.

The only way to make someone an operator: there is no staff sign-up and no invite code. The person
signs up as a normal user first; this command promotes them. They still have to enrol in TOTP
two-step verification before `/staff` or `/admin/` lets them in (`ENFORCE_STAFF_MFA`).

Run with the ``greenlit_owner`` role (``auth_user_groups`` is read-only for ``greenlit_app``)::

    python manage.py grant_staff --email ops@example.com --role ops --reason "Joined the ops rota"
    python manage.py grant_staff --email ops@example.com --role ops --revoke --reason "Left"

See docs/staff-access.md.
"""

from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.core import audit
from apps.core.management.commands.seed_staff_roles import STAFF_GROUPS
from apps.core.models import User

SUPERADMIN = "superadmin"
ROLES = (SUPERADMIN, *STAFF_GROUPS)
MIN_REASON = 10


class Command(BaseCommand):
    help = "Grant or revoke a staff role (superadmin, ops, billing, readonly) for an account."

    def add_arguments(self, parser):
        parser.add_argument("--email", required=True, help="Email of an existing account.")
        parser.add_argument("--role", required=True, choices=ROLES)
        parser.add_argument("--reason", required=True, help="Why; kept in the staff audit log.")
        parser.add_argument("--revoke", action="store_true", help="Take the role away instead.")

    def handle(self, *args, email: str, role: str, reason: str, revoke: bool, **options):
        reason = reason.strip()
        if len(reason) < MIN_REASON:
            raise CommandError(f"--reason must be at least {MIN_REASON} characters.")
        user = User.objects.filter(email__iexact=email.strip()).first()
        if user is None:
            raise CommandError(
                "No account with that email. Ask them to sign up first; this command never "
                "creates accounts."
            )

        with transaction.atomic():
            before = _snapshot(user)
            if role == SUPERADMIN:
                user.is_superuser = not revoke
            else:
                group, _ = Group.objects.get_or_create(name=role)
                if revoke:
                    user.groups.remove(group)
                else:
                    user.groups.add(group)
            has_any_role = user.is_superuser or user.groups.filter(name__in=STAFF_GROUPS).exists()
            user.is_staff = has_any_role
            user.save(update_fields=["is_staff", "is_superuser", "updated_at"])
            after = _snapshot(user)
            if before != after:
                audit.record_staff(
                    "staff.role.revoked" if revoke else "staff.role.granted",
                    "core.user",
                    user.pk,
                    reason=f"[cli] {reason}",
                    before=before,
                    after=after,
                )

        verb = "Revoked" if revoke else "Granted"
        roles = ", ".join(after["roles"]) or "none"
        state = "no change" if before == after else f"roles now {roles}"
        self.stdout.write(self.style.SUCCESS(f"{verb} {role} for user {user.pk} ({state})."))
        if user.is_staff and not revoke:
            self.stdout.write(
                "They must sign in and enrol two-step verification at /two-step/setup before "
                "/staff or /admin/ opens."
            )


def _snapshot(user: User) -> dict:
    roles = sorted(user.groups.filter(name__in=STAFF_GROUPS).values_list("name", flat=True))
    if user.is_superuser:
        roles.insert(0, SUPERADMIN)
    return {"is_staff": user.is_staff, "roles": roles}
