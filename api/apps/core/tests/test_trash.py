"""Tests for self-serve Trash & 30-day recovery endpoints (M9-07)."""

from datetime import timedelta
from types import SimpleNamespace

import pytest
from django.db import DatabaseError, connection, transaction
from django.test import Client
from django.utils import timezone
from tests.support import seed_spine, stored_file

from apps.core.models import Membership, MembershipStatus, Project, ProjectMember, Role, User
from apps.core.purge import purge_org_deleted
from apps.core.services import create_organisation
from apps.core.tenancy import org_scope
from apps.defects import status as defect_status
from apps.defects.models import Defect, DefectReviewState
from apps.files.storage import get_storage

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


@pytest.fixture
def world():
    """An owner, a tester and a project with one of everything in it."""
    owner = User.objects.create_user("w-owner@example.test", "x" * 14, name="Owner")
    tester = User.objects.create_user("w-tester@example.test", "x" * 14, name="Tester")
    org = create_organisation(owner, "Trash World", "trash-world")
    with org_scope(org.pk, owner.pk):
        Membership.objects.create(
            org_id=org.pk, user=tester, role=Role.QA_ENGINEER, status=MembershipStatus.ACTIVE
        )
        project = Project.objects.create(org_id=org.pk, key="TRS", name="Trash Project")
        ProjectMember.objects.create(org_id=org.pk, project=project, user=tester)
        upload = stored_file(org, project, "evidence.png")
        spine = seed_spine(org, project, owner, tester, upload)
    return SimpleNamespace(
        org=org, owner=owner, tester=tester, project=project, upload=upload, **spine
    )


def _client(user, org):
    client = Client(headers={"X-Org": org.slug})
    client.force_login(user)
    return client


def _as_app_role():
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def _restore(client, kind, pk):
    return client.post(
        "/api/trash/restore/",
        data={"kind": kind, "id": str(pk)},
        content_type="application/json",
    )


def test_an_owner_deletes_a_defect_and_restores_it(world):
    _as_app_role()
    url = f"/api/projects/TRS/defects/{world.defect.display_no}/"
    tester, owner = _client(world.tester, world.org), _client(world.owner, world.org)
    assert tester.get(url).json()["actions"]["delete"] is False
    assert tester.delete(url).status_code == 403

    assert owner.get(url).json()["actions"]["delete"] is True
    assert owner.delete(url).status_code == 204
    assert owner.get(url).status_code == 404
    assert [row["id"] for row in owner.get("/api/trash/").json()] == [str(world.defect.pk)]

    assert _restore(owner, "defect", world.defect.pk).status_code == 204
    history = [line["text"] for line in owner.get(url).json()["history"]]
    assert history[:2] == ["restored it from the trash", "moved it to the trash"]


def test_a_defect_another_was_merged_into_cannot_be_deleted(world):
    with org_scope(world.org.pk, world.owner.pk):
        draft = defect_status.create_defect(world.project, world.owner, title="Same bug")
        Defect.objects.filter(pk=draft.pk).update(
            merged_into=world.defect, review_state=DefectReviewState.MERGED
        )
    _as_app_role()
    owner = _client(world.owner, world.org)
    refused = owner.delete(f"/api/projects/TRS/defects/{world.defect.display_no}/")
    assert refused.status_code == 400
    assert "merged into this one" in refused.json()["detail"]


def test_deleting_a_project_hides_it_and_restoring_brings_everything_back(world):
    _as_app_role()
    owner = _client(world.owner, world.org)
    shared = f"/api/shared/{world.share_token}/"
    assert Client().get(shared).status_code == 200

    assert owner.delete("/api/projects/TRS/").status_code == 204
    assert owner.get("/api/projects/TRS/").status_code == 404
    assert owner.get("/api/projects/").json() == []
    assert owner.get(f"/api/files/{world.upload.pk}/").status_code == 404
    assert Client().get(shared).status_code == 404

    taken = owner.post(
        "/api/projects/", data={"name": "New", "key": "TRS"}, content_type="application/json"
    )
    assert taken.status_code == 400 and "deleted project" in taken.json()["detail"]

    assert _restore(owner, "project", world.project.pk).status_code == 204
    assert owner.get(f"/api/projects/TRS/defects/{world.defect.display_no}/").status_code == 200
    assert Client().get(shared).status_code == 200


def test_a_defect_of_a_deleted_project_needs_the_project_first(world):
    _as_app_role()
    owner = _client(world.owner, world.org)
    owner.delete(f"/api/projects/TRS/defects/{world.defect.display_no}/")
    owner.delete("/api/projects/TRS/")
    refused = _restore(owner, "defect", world.defect.pk)
    assert refused.status_code == 400 and "TRS" in refused.json()["detail"]
    assert _restore(owner, "project", world.project.pk).status_code == 204
    assert _restore(owner, "defect", world.defect.pk).status_code == 204


def _rows_left(org_id) -> dict[str, int]:
    """Rows this organisation still has, for every table that holds a project's records."""
    kept = {"core_organisation", "core_membership", "core_auditevent", "core_job"}
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT table_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND column_name = 'org_id'"
        )
        found = {}
        for (table,) in cursor.fetchall():
            if table in kept:
                continue
            cursor.execute(f'SELECT count(*) FROM "{table}" WHERE org_id = %s', [org_id])
            found[table] = cursor.fetchone()[0]
    return {table: count for table, count in found.items() if count}


def test_a_deleted_project_is_erased_after_30_days_and_not_before(world):
    with org_scope(world.org.pk, world.owner.pk):
        other = Project.objects.create(org_id=world.org.pk, key="OTH", name="Other project")
        kept = defect_status.create_defect(other, world.owner, title="Someone else's bug")
        assert get_storage().exists(world.upload.storage_key)

        def deleted_days_ago(days):
            Project.all_objects.filter(pk=world.project.pk).update(
                deleted_at=timezone.now() - timedelta(days=days)
            )

        # As the app role from here on, and with every deferred key checked at once.
        _as_app_role()
        deleted_days_ago(29)
        assert purge_org_deleted(world.org.pk) == {}
        # The function does not trust its caller's cutoff either.
        assert purge_org_deleted(world.org.pk, days=0) == {}
        assert Defect.objects.filter(pk=world.defect.pk).exists()

        deleted_days_ago(31)
        removed = purge_org_deleted(world.org.pk)
        with connection.cursor() as cursor:
            cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")

        assert removed["core_project"] == 1 and removed["reports_report"] >= 1
        assert not get_storage().exists(world.upload.storage_key)
        assert _rows_left(world.org.pk) == {
            "core_project": 1,
            "core_projectcounter": 1,
            "defects_defect": 1,
        }
        assert Defect.objects.filter(pk=kept.pk).exists()


def test_frozen_records_still_refuse_a_delete_while_their_project_is_recoverable(world):
    with org_scope(world.org.pk, world.owner.pk):
        Project.all_objects.filter(pk=world.project.pk).update(
            deleted_at=timezone.now() - timedelta(days=29)
        )
        for table in ("reports_report", "plans_planversion", "plans_planversioncase"):
            with pytest.raises(DatabaseError), transaction.atomic(), connection.cursor() as c:
                c.execute(f"DELETE FROM {table}")
