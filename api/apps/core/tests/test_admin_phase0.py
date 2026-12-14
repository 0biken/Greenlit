"""Phase 0 Admin Portal tests (AP-01 through AP-05)."""

import uuid

import pytest
from django.core.management import call_command
from django.db import DatabaseError, connection, transaction
from django.test import Client
from django.utils import timezone
from tests.support import Browser

from apps.ai import client as ai_client
from apps.ai.features import DRAFT_REQUIREMENTS
from apps.ai.models import AiCall, CallOutcome
from apps.ai.usage import AiBlocked, AiDisabled, OrgSuspended, ensure_allowance
from apps.core.admin_site import greenlit_admin_site
from apps.core.audit import record_staff
from apps.core.management.commands.seed_staff_roles import STAFF_GROUPS
from apps.core.models import (
    Job,
    JobState,
    Membership,
    MembershipStatus,
    Organisation,
    OrgRegistry,
    Project,
    Role,
    StaffAuditEvent,
    User,
)
from apps.core.services import ServiceError
from apps.core.tenancy import org_scope
from apps.files.models import FileState, StoredFile
from apps.files.services import request_upload

pytestmark = pytest.mark.django_db


def as_app_role():
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def make_org(name: str, slug: str, **kwargs) -> Organisation:
    org_id = uuid.uuid4()
    with org_scope(org_id):
        return Organisation.objects.create(id=org_id, name=name, slug=slug, **kwargs)


# --- AP-01: Append-only StaffAuditEvent ------------------------------------------------------


def test_staff_audit_event_appends_and_rejects_update_or_delete_as_owner():
    staff = User.objects.create_user("staff1@example.com", "x" * 14, is_staff=True)
    event = record_staff(
        "org.quota_updated",
        "core.organisation",
        "00000000-0000-0000-0000-000000000001",
        actor=staff,
        reason="Beta partner allowance bump",
        target_org_id="00000000-0000-0000-0000-000000000001",
        before={"ai_allowance": 2000, "plan_tier": "starter"},
        after={"ai_allowance": 5000, "plan_tier": "starter"},
    )
    stored = StaffAuditEvent.objects.get(id=event.id)
    assert stored.before == {"ai_allowance": 2000}
    assert stored.after == {"ai_allowance": 5000}
    assert stored.reason == "Beta partner allowance bump"

    with pytest.raises(DatabaseError, match="append-only"), transaction.atomic():
        StaffAuditEvent.objects.filter(id=event.id).update(action="tampered")
    with pytest.raises(DatabaseError, match="append-only"), transaction.atomic():
        StaffAuditEvent.objects.filter(id=event.id).delete()


def test_app_role_can_insert_and_read_staff_audit_but_not_mutate():
    staff = User.objects.create_user("staff2@example.com", "x" * 14, is_staff=True)
    as_app_role()
    event = record_staff(
        "staff.test", "core.user", staff.id, actor=staff, reason="Read/insert test"
    )
    assert StaffAuditEvent.objects.filter(id=event.id).exists()

    with pytest.raises(DatabaseError, match="permission denied"), transaction.atomic():
        StaffAuditEvent.objects.filter(id=event.id).update(reason="tampered")
    with pytest.raises(DatabaseError, match="permission denied"), transaction.atomic():
        StaffAuditEvent.objects.filter(id=event.id).delete()


# --- AP-02 & AP-03: Hardened Django /admin/ --------------------------------------------------


def test_admin_index_and_metadata_only_registrations_work_under_app_role(settings):
    settings.ENFORCE_STAFF_MFA = True
    browser = Browser()
    browser.sign_up_and_in("ops@example.com")
    staff = User.objects.get(email="ops@example.com")
    staff.is_staff = True
    staff.is_superuser = True
    staff.save(update_fields=["is_staff", "is_superuser"])
    browser.enrol_totp()

    as_app_role()
    res = browser.client.get("/admin/")
    assert res.status_code == 200
    assert b"Greenlit Ops Admin" in res.content

    # Verify zero-content exclusions on ModelAdmins
    ai_admin = greenlit_admin_site._registry[AiCall]
    assert "reply" not in (ai_admin.fields or ())
    assert "gaps" not in (ai_admin.fields or ())

    file_admin = greenlit_admin_site._registry[StoredFile]
    assert "original_name" not in (file_admin.fields or ())
    assert "storage_key" not in (file_admin.fields or ())


def test_scoped_tenant_admin_requires_org_id_and_isolates_rows(settings):
    settings.ENFORCE_STAFF_MFA = False
    staff = User.objects.create_user(
        "scopedstaff@example.com", "x" * 14, is_staff=True, is_superuser=True
    )
    org_a = make_org("Org Alpha", "org-alpha-adm")
    org_b = make_org("Org Bravo", "org-bravo-adm")
    with org_scope(org_a.id):
        Job.objects.create(org_id=org_a.id, kind="draft_requirements", state=JobState.DEAD)
        AiCall.objects.create(
            org_id=org_a.id,
            feature="draft_requirements",
            model="stub",
            prompt_version="v1",
            input_hash="h1",
            outcome=CallOutcome.OK,
            reply={"secret_prd": "ALPHA_PRIVATE_TEXT"},
        )
    with org_scope(org_b.id):
        Job.objects.create(org_id=org_b.id, kind="scan_file", state=JobState.FAILED)

    as_app_role()
    client = Client()
    client.force_login(staff)

    # Without ?org_id, returns empty changelist without crashing on forced RLS
    unscoped = client.get("/admin/core/job/")
    assert unscoped.status_code == 200
    assert b"draft_requirements" not in unscoped.content
    assert b"scan_file" not in unscoped.content

    # Scoped to Org A shows Org A's job only
    scoped_a = client.get(f"/admin/core/job/?org_id={org_a.id}")
    assert scoped_a.status_code == 200
    assert b"draft_requirements" in scoped_a.content
    assert b"scan_file" not in scoped_a.content

    # AiCall admin never renders reply text even when scoped
    ai_res = client.get(f"/admin/ai/aicall/?org_id={org_a.id}")
    assert ai_res.status_code == 200
    assert b"ALPHA_PRIVATE_TEXT" not in ai_res.content


def test_admin_edits_write_to_staff_audit_event_not_django_admin_log(settings):
    settings.ENFORCE_STAFF_MFA = False
    staff = User.objects.create_user(
        "auditorstaff@example.com", "x" * 14, is_staff=True, is_superuser=True
    )
    org = make_org("Editable Org", "editable-org")
    assert OrgRegistry.objects.filter(organisation_id=org.id).exists()

    as_app_role()
    client = Client()
    client.force_login(staff)

    res = client.post(
        f"/admin/core/organisation/{org.id}/change/?org_id={org.id}",
        {
            "name": "Editable Org",
            "slug": "editable-org",
            "plan_tier": "team",
            "ai_allowance": "5000",
            "ai_enabled": "",
            "storage_limit_bytes": str(20 * 1024**3),
            "is_comped": "on",
        },
    )
    assert res.status_code == 302

    with org_scope(org.id):
        org.refresh_from_db()
        assert org.plan_tier == "team"
        assert org.ai_allowance == 5000
        assert org.ai_enabled is False
        assert org.is_comped is True
        assert org.storage_limit_bytes == 20 * 1024**3

    ev = StaffAuditEvent.objects.filter(
        action="admin.organisation.changed", target_id=str(org.id)
    ).latest("at")
    assert ev.actor_id == staff.id
    assert ev.target_org_id == org.id
    assert ev.before["ai_enabled"] is True
    assert ev.after["ai_enabled"] is False
    assert ev.after["plan_tier"] == "team"


# --- AP-04: Service & Middleware enforcement -------------------------------------------------


def test_ai_enabled_false_blocks_ensure_allowance():
    org = make_org("No AI Org", "no-ai-org", ai_enabled=False)
    with org_scope(org.id):
        with pytest.raises(AiDisabled) as exc:
            ensure_allowance(org.id)
        assert exc.value.code == "ai_disabled"


def test_suspended_org_and_cached_reused_ai_calls_are_blocked():
    suspended = make_org("Suspended AI", "suspended-ai", suspended_at=timezone.now())
    with org_scope(suspended.id):
        with pytest.raises(OrgSuspended) as exc:
            ensure_allowance(suspended.id)
        assert isinstance(exc.value, AiBlocked)
        assert exc.value.code == "org_suspended"

    killed = make_org("Killed Cached AI", "killed-cached-ai")
    with org_scope(killed.id):
        # Prime cache with an OK call, then flip ai_enabled=False and verify client.run refuses.
        res = ai_client.run(
            DRAFT_REQUIREMENTS,
            org_id=killed.id,
            document="Users must be able to pay by card.",
            existing=[],
        )
        assert res.call.outcome == CallOutcome.OK
        killed.ai_enabled = False
        killed.save(update_fields=["ai_enabled", "updated_at"])
        with pytest.raises(AiDisabled):
            ai_client.run(
                DRAFT_REQUIREMENTS,
                org_id=killed.id,
                document="Users must be able to pay by card.",
                existing=[],
            )


def test_storage_limit_bytes_overrides_default_quota():
    owner = User.objects.create_user("quotaowner@example.com", "x" * 14)
    org = make_org("Custom Quota", "custom-quota", storage_limit_bytes=1024)
    with org_scope(org.id, owner.pk):
        membership = Membership.objects.create(
            org_id=org.id, user=owner, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )
        project = Project.objects.create(org_id=org.id, name="P", key="QTA")

        # 500 bytes fits inside 1024
        stored, _ = request_upload(membership, project, "evidence", "a.png", 500)
        assert stored.state == FileState.PENDING

        # Another 600 bytes exceeds 1024
        with pytest.raises(ServiceError) as exc:
            request_upload(membership, project, "evidence", "b.png", 600)
        assert exc.value.code == "quota"


def test_suspended_org_blocks_org_scoped_requests_but_keeps_me_open():
    browser = Browser()
    browser.sign_up_and_in("susp@example.com")
    user = User.objects.get(email="susp@example.com")
    org = make_org("Suspended Org", "suspended-org", suspended_at=timezone.now())
    with org_scope(org.id, user.pk):
        Membership.objects.create(
            org_id=org.id, user=user, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )

    assert browser.api("get", "/api/me/").status_code == 200
    blocked = browser.api("get", "/api/org/", org="suspended-org")
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "org_suspended"


# --- AP-05: seed_staff_roles command ---------------------------------------------------------


def test_seed_staff_roles_is_idempotent():
    from django.contrib.auth.models import Group

    call_command("seed_staff_roles")
    call_command("seed_staff_roles")
    names = set(Group.objects.filter(name__in=STAFF_GROUPS).values_list("name", flat=True))
    assert names == set(STAFF_GROUPS)
