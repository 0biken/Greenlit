"""Tests for 30-day soft-delete purge (M9-07) and self-serve account deletion (M9-08)."""

from datetime import timedelta

import pytest
from allauth.account.models import EmailAddress
from django.db import connection
from django.test import Client
from django.utils import timezone

from apps.core.models import (
    AuditEvent,
    Membership,
    MembershipStatus,
    Project,
    ProjectMember,
    Role,
    User,
)
from apps.core.purge import purge_org_deleted
from apps.core.services import create_organisation
from apps.core.tenancy import org_scope
from apps.defects import status as defect_status
from apps.defects.models import Defect

pytestmark = pytest.mark.django_db


def test_purge_only_removes_rows_soft_deleted_over_30_days_ago():
    owner = User.objects.create_user("purge-owner@example.test", "x" * 14, name="Purge Owner")
    org = create_organisation(owner, "Purge Org", "purge-org")
    now = timezone.now()

    with org_scope(org.pk, owner.pk):
        project = Project.objects.create(org_id=org.pk, key="PRG", name="Purge Project")
        old_bug = defect_status.create_defect(project, owner, title="Expired bug")
        recent_bug = defect_status.create_defect(project, owner, title="Recent deleted bug")
        active_bug = defect_status.create_defect(project, owner, title="Active bug")

        Defect.all_objects.filter(pk=old_bug.pk).update(deleted_at=now - timedelta(days=31))
        Defect.all_objects.filter(pk=recent_bug.pk).update(deleted_at=now - timedelta(days=5))

        removed = purge_org_deleted(org.pk, now=now)

        assert removed.get("defects.Defect") == 1
        assert not Defect.all_objects.filter(pk=old_bug.pk).exists()
        assert Defect.all_objects.filter(pk=recent_bug.pk).exists()
        assert Defect.all_objects.filter(pk=active_bug.pk).exists()


def test_delete_me_anonymizes_account_and_ends_session():
    user = User.objects.create_user("bye@example.test", "x" * 14, name="Leaving User")
    client = Client()
    client.force_login(user)

    res = client.post("/api/me/delete/")
    assert res.status_code == 204

    user.refresh_from_db()
    assert not user.is_active
    assert user.name == ""
    assert user.email.endswith("@deleted.greenlit.invalid")
    assert not user.has_usable_password()
    assert client.get("/api/me/").status_code == 403


def as_app_role():
    """CI connects as a superuser, which skips row-level security. The running app does not."""
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def _person(email):
    return User.objects.create_user(email, "x" * 14, name=email.split("@")[0])


def _join(org, user, role):
    with org_scope(org.pk):
        return Membership.objects.create(
            org_id=org.pk, user=user, role=role, status=MembershipStatus.ACTIVE
        )


def test_delete_me_leaves_every_organisation_the_person_belongs_to():
    first_owner, second_owner = _person("first@example.test"), _person("second@example.test")
    leaver = _person("leaver@example.test")
    EmailAddress.objects.create(user=leaver, email=leaver.email, verified=True, primary=True)
    first = create_organisation(first_owner, "First Org", "first-org")
    second = create_organisation(second_owner, "Second Org", "second-org")
    _join(first, leaver, Role.QA_ENGINEER)
    _join(second, leaver, Role.DEVELOPER)
    with org_scope(first.pk):
        project = Project.objects.create(org_id=first.pk, key="LEV", name="Leaver Project")
        ProjectMember.objects.create(org_id=first.pk, project=project, user=leaver)

    client = Client()
    client.force_login(leaver)
    as_app_role()
    res = client.post("/api/me/delete/")

    assert res.status_code == 204
    for org in (first, second):
        with org_scope(org.pk):
            assert not Membership.objects.filter(user_id=leaver.pk).exists()
            assert Membership.all_objects.get(user_id=leaver.pk).status == MembershipStatus.REMOVED
            assert not ProjectMember.objects.filter(user_id=leaver.pk).exists()
            assert AuditEvent.objects.filter(action="member.removed").count() == 1
    assert not EmailAddress.objects.filter(user=leaver).exists()
    leaver.refresh_from_db()
    assert not leaver.is_active
    assert leaver.email.endswith("@deleted.greenlit.invalid")


def test_delete_me_is_refused_for_the_only_owner_and_changes_nothing():
    owner, other_owner = _person("sole@example.test"), _person("other@example.test")
    org = create_organisation(owner, "Sole Org", "sole-org")
    elsewhere = create_organisation(other_owner, "Elsewhere", "elsewhere")
    _join(elsewhere, owner, Role.VIEWER)

    client = Client()
    client.force_login(owner)
    as_app_role()
    res = client.post("/api/me/delete/")

    assert res.status_code == 400
    assert res.json()["code"] == "last_owner"
    assert "Sole Org" in res.json()["detail"]
    for where in (org, elsewhere):
        with org_scope(where.pk):
            assert Membership.objects.filter(user_id=owner.pk).count() == 1
    owner.refresh_from_db()
    assert owner.is_active
    assert owner.email == "sole@example.test"


def test_delete_me_is_allowed_when_another_owner_remains():
    owner, co_owner = _person("leaving-owner@example.test"), _person("co-owner@example.test")
    org = create_organisation(owner, "Shared Org", "shared-org")
    _join(org, co_owner, Role.OWNER)

    client = Client()
    client.force_login(owner)
    as_app_role()

    assert client.post("/api/me/delete/").status_code == 204
    with org_scope(org.pk):
        assert Membership.objects.filter(role=Role.OWNER).count() == 1
