"""Tests for 30-day soft-delete purge (M9-07) and self-serve account deletion (M9-08)."""

from datetime import timedelta

import pytest
from django.test import Client
from django.utils import timezone

from apps.core.models import Project, User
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
