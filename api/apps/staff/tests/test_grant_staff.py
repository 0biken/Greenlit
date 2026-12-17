"""`grant_staff`: the only way to make an operator (docs/staff-access.md)."""

import pytest
from django.core.management import CommandError, call_command
from django.test import Client

from apps.core.models import StaffAuditEvent, User

pytestmark = pytest.mark.django_db

REASON = "Joined the operations rota"


def grant(email: str, role: str, *, revoke: bool = False, reason: str = REASON) -> None:
    call_command("grant_staff", email=email, role=role, reason=reason, revoke=revoke)


def test_grant_and_revoke_a_role_and_audit_each_change():
    user = User.objects.create_user("new-op@example.com", "x" * 14)

    grant("NEW-OP@example.com", "ops")
    user.refresh_from_db()
    assert user.is_staff and not user.is_superuser
    assert list(user.groups.values_list("name", flat=True)) == ["ops"]

    grant("new-op@example.com", "ops")  # again: nothing changes, nothing is logged
    events = StaffAuditEvent.objects.filter(target_id=str(user.pk)).order_by("at")
    assert [e.action for e in events] == ["staff.role.granted"]
    assert events[0].actor is None
    assert events[0].reason.startswith("[cli] ")

    grant("new-op@example.com", "ops", revoke=True)
    user.refresh_from_db()
    assert not user.is_staff
    assert not user.groups.exists()
    assert StaffAuditEvent.objects.filter(
        target_id=str(user.pk), action="staff.role.revoked"
    ).exists()


def test_superadmin_and_a_group_are_separate_roles():
    user = User.objects.create_user("lead-op@example.com", "x" * 14)
    grant("lead-op@example.com", "superadmin")
    grant("lead-op@example.com", "billing")
    grant("lead-op@example.com", "superadmin", revoke=True)
    user.refresh_from_db()
    assert user.is_staff and not user.is_superuser
    assert list(user.groups.values_list("name", flat=True)) == ["billing"]


def test_never_creates_an_account_and_needs_a_real_reason():
    with pytest.raises(CommandError, match="sign up first"):
        grant("nobody@example.com", "ops")
    assert not User.objects.filter(email="nobody@example.com").exists()

    User.objects.create_user("terse@example.com", "x" * 14)
    with pytest.raises(CommandError, match="--reason"):
        grant("terse@example.com", "ops", reason="ok")
    assert not User.objects.get(email="terse@example.com").is_staff


def test_a_granted_operator_still_has_to_enrol_two_step(settings):
    settings.ENFORCE_STAFF_MFA = True
    user = User.objects.create_user("no-totp-op@example.com", "x" * 14)
    grant("no-totp-op@example.com", "superadmin")

    client = Client()
    client.force_login(user)
    me = client.get("/api/me/")
    assert me.status_code == 200
    assert me.json()["is_staff"] is True
    assert me.json()["needs_staff_mfa"] is True
    assert client.get("/api/staff/overview/").status_code == 403
    assert client.get("/admin/").status_code == 403
