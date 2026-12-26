"""Tests for self-serve Trash & 30-day recovery endpoints (M9-07)."""

import pytest
from django.test import Client

from apps.core.models import Project, User
from apps.core.services import create_organisation
from apps.core.tenancy import org_scope
from apps.defects import status as defect_status
from apps.defects.models import Defect

pytestmark = pytest.mark.django_db


def test_trash_lists_and_restores_soft_deleted_records():
    owner = User.objects.create_user("trash-owner@example.test", "x" * 14, name="Trash Owner")
    org = create_organisation(owner, "Trash Org", "trash-org")

    with org_scope(org.pk, owner.pk):
        project = Project.objects.create(org_id=org.pk, key="TRS", name="Trash Project")
        defect = defect_status.create_defect(project, owner, title="Accidentally deleted bug")
        defect.delete()

    client = Client()
    client.force_login(owner)

    listed = client.get("/api/trash/", headers={"X-Org": org.slug})
    assert listed.status_code == 200
    rows = listed.json()
    assert len(rows) == 1
    assert rows[0]["kind"] == "defect"
    assert rows[0]["id"] == str(defect.pk)

    restored = client.post(
        "/api/trash/restore/",
        data={"kind": "defect", "id": str(defect.pk)},
        content_type="application/json",
        headers={"X-Org": org.slug},
    )
    assert restored.status_code == 204

    with org_scope(org.pk, owner.pk):
        assert Defect.objects.filter(pk=defect.pk).exists()
    assert client.get("/api/trash/", headers={"X-Org": org.slug}).json() == []
