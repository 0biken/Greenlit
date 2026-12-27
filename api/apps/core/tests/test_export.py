"""The organisation export (M9-08): complete, private to its organisation, and kept for a week."""

import io
import json
import zipfile
from datetime import timedelta
from types import SimpleNamespace

import pytest
from django.db import connection
from django.test import Client
from django.utils import timezone
from tests.support import PNG_BYTES, identity_images, seed_spine, stored_file

from apps.core import audit, export
from apps.core.models import (
    AuditEvent,
    Job,
    JobState,
    Membership,
    MembershipStatus,
    Organisation,
    Project,
    ProjectMember,
    Role,
    User,
)
from apps.core.purge import purge_org_deleted, run_purge
from apps.core.services import create_organisation
from apps.core.tenancy import org_scope
from apps.files.storage import get_storage

pytestmark = pytest.mark.django_db


def _world(slug):
    owner = User.objects.create_user(f"{slug}-owner@example.test", "x" * 14, name=f"{slug} owner")
    tester = User.objects.create_user(f"{slug}-qa@example.test", "x" * 14, name=f"{slug} tester")
    org = create_organisation(owner, slug.title(), slug)
    with org_scope(org.pk, owner.pk):
        Membership.objects.create(
            org_id=org.pk, user=tester, role=Role.QA_ENGINEER, status=MembershipStatus.ACTIVE
        )
        project = Project.objects.create(org_id=org.pk, key="EXP", name=f"{slug} project")
        ProjectMember.objects.create(org_id=org.pk, project=project, user=tester)
        upload = stored_file(org, project, "evidence.png")
        spine = seed_spine(org, project, owner, tester, upload, label=slug)
        identity_images(org, tester)
    return SimpleNamespace(
        org=org, owner=owner, tester=tester, project=project, upload=upload, **spine
    )


@pytest.fixture
def world():
    return _world("alpha")


def _client(user, org):
    client = Client(headers={"X-Org": org.slug})
    client.force_login(user)
    return client


def _as_app_role():
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def _export(client, callbacks) -> zipfile.ZipFile:
    with callbacks(execute=True):
        started = client.post("/api/org/export/")
    assert started.status_code == 202, started.content
    done = client.get("/api/org/export/").json()
    assert done["job"]["state"] == "succeeded", done
    response = Client().get(done["url"])
    assert response.status_code == 200
    assert "attachment" in response["Content-Disposition"]
    return zipfile.ZipFile(io.BytesIO(response.getvalue()))


def _rows(archive, table) -> list[dict]:
    return json.loads(archive.read(f"records/{table}.json"))


def test_the_export_holds_every_row_and_file_the_organisation_has(
    world, django_capture_on_commit_callbacks
):
    _world("bravo")  # must not appear anywhere
    with org_scope(world.org.pk):
        for n in range(501):  # the audit log used to stop at 500
            audit.record("test.event", "thing", str(n), actor=world.owner)
    _as_app_role()
    archive = _export(_client(world.owner, world.org), django_capture_on_commit_callbacks)

    with org_scope(world.org.pk):
        for model in export.exported_models():
            manager = getattr(model, "all_objects", model.objects)
            held = manager.filter(org_id=world.org.pk).count()
            exported = _rows(archive, model._meta.db_table)
            assert len(exported) == held, model._meta.db_table
        assert AuditEvent.objects.filter(action="organisation.exported").count() == 1

    for table in ("core_auditevent", "plans_caserevision", "runs_evidence", "defects_retest"):
        assert _rows(archive, table)

    result = next(r for r in _rows(archive, "runs_caseresult") if r["id"] == str(world.result.pk))
    assert result["outcome"] == "failed" and "payment times out" in result["note"]
    names = archive.namelist()
    kept = f"files/EXP/{world.upload.pk}-evidence.png"
    assert archive.read(kept) == PNG_BYTES
    assert len([n for n in names if n.startswith("files/")]) == len(
        [f for f in _rows(archive, "files_storedfile") if f["state"] == "available"]
    )
    images = {n: archive.read(n) for n in names if n.startswith("images/")}
    assert sorted(images.values()) == [b"alpha member_photo", b"alpha org_logo"]
    people = {p["email"] for p in json.loads(archive.read("people.json"))}
    assert {world.owner.email, world.tester.email} <= people
    everything = b"".join(archive.read(n) for n in names)
    assert b"bravo" not in everything


def test_every_tenant_table_is_exported():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT table_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND column_name = 'org_id'"
        )
        tables = {row[0] for row in cursor.fetchall()}
    assert {m._meta.db_table for m in export.exported_models()} == tables - {"core_job"}


def test_no_credential_or_storage_address_is_exported(world, django_capture_on_commit_callbacks):
    _as_app_role()
    archive = _export(_client(world.owner, world.org), django_capture_on_commit_callbacks)
    assert "token_hash" not in _rows(archive, "reports_sharelink")[0]
    assert "storage_key" not in _rows(archive, "files_storedfile")[0]
    assert "storage_key" not in _rows(archive, "files_identityimage")[0]
    assert set(json.loads(archive.read("people.json"))[0]) == {"id", "name", "email"}


def test_a_file_missing_from_storage_is_named_and_does_not_stop_the_export(
    world, django_capture_on_commit_callbacks
):
    get_storage().delete(world.upload.storage_key)
    _as_app_role()
    archive = _export(_client(world.owner, world.org), django_capture_on_commit_callbacks)
    assert str(world.upload.pk) in archive.read("README.txt").decode()


def test_only_owners_and_admins_can_export(world):
    _as_app_role()
    tester = _client(world.tester, world.org)
    assert tester.get("/api/org/export/").status_code == 403
    assert tester.post("/api/org/export/").status_code == 403


def test_asking_twice_prepares_one_export(world):
    _as_app_role()
    client = _client(world.owner, world.org)
    assert client.get("/api/org/export/").json() == {
        "job": None,
        "url": None,
        "ready_at": None,
        "expires_at": None,
    }
    first = client.post("/api/org/export/").json()  # its job has not run yet
    assert client.post("/api/org/export/").json()["job"]["id"] == first["job"]["id"]
    assert first["url"] is None and first["job"]["running"] is True


def test_a_new_export_replaces_the_last_and_old_ones_are_removed(
    world, django_capture_on_commit_callbacks
):
    client = _client(world.owner, world.org)
    _export(client, django_capture_on_commit_callbacks)
    with org_scope(world.org.pk):
        first = export.latest(world.org.pk)
        assert get_storage().exists(export.storage_key(first))
    _export(client, django_capture_on_commit_callbacks)
    with org_scope(world.org.pk):
        second = export.latest(world.org.pk)
        assert not get_storage().exists(export.storage_key(first))

        Job.objects.filter(pk=second.pk).update(created_at=timezone.now() - timedelta(days=6))
        run_purge(Job.objects.create(org_id=world.org.pk, kind="purge"))
        assert get_storage().exists(export.storage_key(second))

        Job.objects.filter(pk=second.pk).update(created_at=timezone.now() - timedelta(days=8))
        run_purge(Job.objects.create(org_id=world.org.pk, kind="purge"))
        assert not get_storage().exists(export.storage_key(second))
    assert client.get("/api/org/export/").json()["job"] is None


def test_erasing_the_organisation_erases_its_export(world, django_capture_on_commit_callbacks):
    _export(_client(world.owner, world.org), django_capture_on_commit_callbacks)
    with org_scope(world.org.pk):
        key = export.storage_key(export.latest(world.org.pk))
        assert Job.objects.get(kind=export.KIND).state == JobState.SUCCEEDED
        Organisation.objects.filter(pk=world.org.pk).update(
            deleted_at=timezone.now() - timedelta(days=31)
        )
        purge_org_deleted(world.org.pk)
    assert not get_storage().exists(key)
