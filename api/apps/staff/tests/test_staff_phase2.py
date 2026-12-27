"""Phase 2 Admin Portal tests: lifecycle recovery, exports, credits, and access review."""

import uuid
from datetime import timedelta

import pytest
from django.contrib.auth.models import Group
from django.core import mail
from django.core.management import call_command
from django.db import connection
from django.test import Client
from django.utils import timezone
from tests.support import seed_spine, stored_file

from apps.core.models import (
    AuditEvent,
    Job,
    JobState,
    Membership,
    MembershipStatus,
    Organisation,
    Project,
    Role,
    StaffAuditEvent,
    User,
)
from apps.core.ops_metrics import record_security_event
from apps.core.purge import purge_org_deleted
from apps.core.services import ServiceError, delete_account
from apps.core.tenancy import org_scope
from apps.defects.models import Defect, Retest
from apps.files.models import StoredFile
from apps.files.services import request_upload
from apps.files.storage import get_storage
from apps.plans.models import PlanVersion
from apps.reports.models import Report, SignOff
from apps.staff.services import csv_safe

pytestmark = pytest.mark.django_db


def as_app_role():
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def make_org(name: str, slug: str, **kwargs) -> Organisation:
    org_id = uuid.uuid4()
    with org_scope(org_id):
        return Organisation.objects.create(id=org_id, name=name, slug=slug, **kwargs)


def make_staff_user(email: str, *, superuser: bool = False, group: str | None = None) -> User:
    call_command("seed_staff_roles")
    user = User.objects.create_user(
        email,
        "x" * 14,
        is_staff=True,
        is_superuser=superuser,
    )
    if group:
        user.groups.add(Group.objects.get(name=group))
    return user


def test_soft_delete_and_restore_within_30_days_writes_dual_audit(settings):
    settings.ENFORCE_STAFF_MFA = False
    ops = make_staff_user("lifecycle@example.com", group="ops")
    org = make_org("Recovery Org", "recovery-org")

    as_app_role()
    client = Client()
    client.force_login(ops)

    # Wrong slug confirmation fails
    bad = client.post(
        f"/api/staff/orgs/{org.id}/soft-delete/",
        data={"confirm_slug": "wrong-slug", "reason": "Customer requested cancellation"},
        content_type="application/json",
    )
    assert bad.status_code == 400
    assert bad.json()["code"] == "slug_mismatch"

    deleted = client.post(
        f"/api/staff/orgs/{org.id}/soft-delete/",
        data={"confirm_slug": "recovery-org", "reason": "Customer requested cancellation"},
        content_type="application/json",
    )
    assert deleted.status_code == 200
    assert deleted.json()["deleted_at"] is not None
    assert deleted.json()["days_until_purge"] == 30

    restored = client.post(
        f"/api/staff/orgs/{org.id}/restore/",
        data={"confirm_slug": "recovery-org", "reason": "Customer resumed subscription"},
        content_type="application/json",
    )
    assert restored.status_code == 200
    assert restored.json()["deleted_at"] is None
    assert restored.json()["days_until_purge"] is None

    with org_scope(org.id):
        assert AuditEvent.objects.filter(org_id=org.id, action="organisation.restored").exists()
    assert StaffAuditEvent.objects.filter(
        action="staff.org.restored", target_id=str(org.id)
    ).exists()


def test_restore_fails_when_30_day_purge_window_expired(settings):
    settings.ENFORCE_STAFF_MFA = False
    ops = make_staff_user("expired-restore@example.com", group="ops")
    org = make_org(
        "Expired Org",
        "expired-org",
        deleted_at=timezone.now() - timedelta(days=31),
    )

    as_app_role()
    client = Client()
    client.force_login(ops)

    res = client.post(
        f"/api/staff/orgs/{org.id}/restore/",
        data={"confirm_slug": "expired-org", "reason": "Attempt late restore"},
        content_type="application/json",
    )
    assert res.status_code == 409
    assert res.json()["code"] == "purge_window_expired"


def test_grant_ai_credits_and_notify_org_export(settings, django_capture_on_commit_callbacks):
    settings.ENFORCE_STAFF_MFA = False
    billing = make_staff_user("credits-bill@example.com", group="billing")
    ops = make_staff_user("export-ops@example.com", group="ops")
    readonly = make_staff_user("ro-p2@example.com", group="readonly")
    owner = User.objects.create_user("owner-export@example.com", "x" * 14)
    org = make_org("Export Org", "export-org", ai_allowance=2000)
    with org_scope(org.id, owner.pk):
        Membership.objects.create(
            org_id=org.id, user=owner, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )

    as_app_role()

    ro_client = Client()
    ro_client.force_login(readonly)
    assert (
        ro_client.post(
            f"/api/staff/orgs/{org.id}/ai-credits/",
            data={"grant_credits": 500, "reason": "Readonly should not grant"},
            content_type="application/json",
        ).status_code
        == 403
    )

    bill_client = Client()
    bill_client.force_login(billing)
    granted = bill_client.post(
        f"/api/staff/orgs/{org.id}/ai-credits/",
        data={"grant_credits": 1500, "reason": "Design partner promo credit top-up"},
        content_type="application/json",
    )
    assert granted.status_code == 200
    assert granted.json()["ai_allowance"] == 3500

    ops_client = Client()
    ops_client.force_login(ops)
    with django_capture_on_commit_callbacks(execute=True):
        notified = ops_client.post(
            f"/api/staff/orgs/{org.id}/notify-export/",
            data={"reason": "Customer requested NDPA data export reminder"},
            content_type="application/json",
        )
    assert notified.status_code == 200
    assert notified.json() == {"org_id": str(org.id), "notified_owners": 1}
    assert any(m.to == ["owner-export@example.com"] for m in mail.outbox)


def test_access_review_compliance_overview_and_csv_exports(settings):
    settings.ENFORCE_STAFF_MFA = False
    staff = make_staff_user("review-staff@example.com", superuser=True)
    org = make_org("Health Org", "health-org")
    with org_scope(org.id):
        Job.objects.create(
            org_id=org.id,
            kind="purge",
            state=JobState.SUCCEEDED,
            finished_at=timezone.now(),
        )

    assert csv_safe("=SUM(A1)") == "'=SUM(A1)"
    assert csv_safe("normal") == "normal"
    for risky in (" =cmd", "|calc", "\n=1+1", "  @SUM(A1)"):
        assert csv_safe(risky).startswith("'")

    as_app_role()
    client = Client()
    client.force_login(staff)

    ov = client.get("/api/staff/overview/")
    assert ov.status_code == 200
    assert ov.json()["last_purge_at"] is not None
    assert "rollup_stale" in ov.json()

    review = client.get("/api/staff/access-review/")
    assert review.status_code == 200
    assert any(r["email"] == "review-staff@example.com" for r in review.json())

    review_csv = client.get("/api/staff/access-review/export/")
    assert review_csv.status_code == 200
    assert "text/csv" in review_csv["Content-Type"]
    assert "review-staff@example.com" in review_csv.content.decode()

    audit_csv = client.get("/api/staff/audit/export/")
    assert audit_csv.status_code == 200
    assert "text/csv" in audit_csv["Content-Type"]

    comp = client.get("/api/staff/compliance/")
    assert comp.status_code == 200
    assert "soft_deleted_orgs" in comp.json()

    # Non-staff gets 404
    regular = User.objects.create_user("reg-p2@example.com", "x" * 14)
    reg_client = Client()
    reg_client.force_login(regular)
    for path in (
        "/api/staff/compliance/",
        "/api/staff/access-review/",
        "/api/staff/access-review/export/",
        "/api/staff/audit/export/",
    ):
        assert reg_client.get(path).status_code == 404


def test_org_restores_at_day_29_and_purges_db_and_storage_at_day_31(settings):
    settings.ENFORCE_STAFF_MFA = False
    ops = make_staff_user("purge-ops@example.com", group="ops")
    lead = User.objects.create_user("purge-lead@example.com", "x" * 14)
    tester = User.objects.create_user("purge-tester@example.com", "x" * 14)
    org = make_org("Purge Cycle Org", "purge-cycle-org")
    with org_scope(org.id, lead.pk):
        Membership.objects.create(
            org_id=org.id, user=lead, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )
        Membership.objects.create(
            org_id=org.id, user=tester, role=Role.QA_ENGINEER, status=MembershipStatus.ACTIVE
        )
        project = Project.objects.create(org_id=org.id, name="Cycle Proj", key="CYC")
        upload = stored_file(org, project, "cycle-evidence.png")
        storage_key = upload.storage_key
        seed_spine(org, project, lead, tester, upload, label="Cycle")
        assert get_storage().exists(storage_key)

    now = timezone.now()
    with org_scope(org.id):
        Organisation.all_objects.filter(pk=org.id).update(deleted_at=now - timedelta(days=29))

    as_app_role()
    ops_client = Client()
    ops_client.force_login(ops)
    restored = ops_client.post(
        f"/api/staff/orgs/{org.id}/restore/",
        data={"confirm_slug": "purge-cycle-org", "reason": "Partner renewed within 30-day window"},
        content_type="application/json",
    )
    assert restored.status_code == 200
    assert get_storage().exists(storage_key)

    # Now expire >30 days and run purge as greenlit_app
    with org_scope(org.id):
        Organisation.all_objects.filter(pk=org.id).update(deleted_at=now - timedelta(days=31))
        removed = purge_org_deleted(org.id, now=now)
        assert removed.get("core.Organisation.purged") == 1
        assert Defect.all_objects.filter(org_id=org.id).count() == 0
        assert Retest.all_objects.filter(org_id=org.id).count() == 0
        assert PlanVersion.all_objects.filter(org_id=org.id).count() == 0
        assert Report.all_objects.filter(org_id=org.id).count() == 0
        assert SignOff.all_objects.filter(org_id=org.id).count() == 0
        assert Project.all_objects.filter(org_id=org.id).count() == 0
        assert StoredFile.all_objects.filter(org_id=org.id).count() == 0
        assert AuditEvent.objects.filter(org_id=org.id).exists()
        org_row = Organisation.all_objects.get(pk=org.id)
        assert org_row.name.startswith("Purged (")
        assert org_row.ai_enabled is False
    assert not get_storage().exists(storage_key)


def test_strict_billing_rbac_and_storage_quota_enforcement(settings):
    settings.ENFORCE_STAFF_MFA = False
    ops = make_staff_user("strict-ops@example.com", group="ops")
    billing = make_staff_user("strict-bill@example.com", group="billing")
    owner = User.objects.create_user("strict-owner@example.com", "x" * 14)
    org = make_org("Billing RBAC", "billing-rbac")
    with org_scope(org.id, owner.pk):
        membership = Membership.objects.create(
            org_id=org.id, user=owner, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )
        project = Project.objects.create(org_id=org.id, name="Quota P", key="QTB")

    as_app_role()
    ops_client, bill_client = Client(), Client()
    ops_client.force_login(ops)
    bill_client.force_login(billing)

    # Ops gets 403 on billing overrides and AI credit grants
    assert (
        ops_client.patch(
            f"/api/staff/orgs/{org.id}/",
            data={"plan_tier": "enterprise", "reason": "Ops should not alter billing tier"},
            content_type="application/json",
        ).status_code
        == 403
    )
    assert (
        ops_client.patch(
            f"/api/staff/orgs/{org.id}/",
            data={"storage_limit_bytes": 512, "reason": "Ops should not alter storage quota"},
            content_type="application/json",
        ).status_code
        == 403
    )
    assert (
        ops_client.post(
            f"/api/staff/orgs/{org.id}/ai-credits/",
            data={"grant_credits": 500, "reason": "Ops should not grant promo credits"},
            content_type="application/json",
        ).status_code
        == 403
    )

    # Billing succeeds and upload service respects updated storage quota
    updated = bill_client.patch(
        f"/api/staff/orgs/{org.id}/",
        data={
            "plan_tier": "team",
            "storage_limit_bytes": 512,
            "is_comped": True,
            "reason": "Billing contract quota adjustment",
        },
        content_type="application/json",
    )
    assert updated.status_code == 200
    assert updated.json()["storage_limit_bytes"] == 512

    with org_scope(org.id, owner.pk):
        with pytest.raises(ServiceError) as exc:
            request_upload(membership, project, "evidence", "big.png", 600)
        assert exc.value.code == "quota"


def test_compliance_tracks_org_exports_and_account_deletions(settings):
    settings.ENFORCE_STAFF_MFA = False
    staff = make_staff_user("comp-staff@example.com", group="readonly")
    owner = User.objects.create_user("comp-owner@example.com", "x" * 14)
    leaver = User.objects.create_user("comp-leaver@example.com", "x" * 14)
    org = make_org("Comp Org", "comp-org")
    with org_scope(org.id, owner.pk):
        Membership.objects.create(
            org_id=org.id, user=owner, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )

    delete_account(leaver)

    as_app_role()
    owner_client = Client()
    owner_client.force_login(owner)
    exp = owner_client.post("/api/org/export/", headers={"X-Org": org.slug})
    assert exp.status_code == 202

    staff_client = Client()
    staff_client.force_login(staff)
    comp = staff_client.get("/api/staff/compliance/").json()
    assert comp["deleted_accounts"] >= 1
    assert comp["org_exports_30d"] >= 1
    assert any(row["org_slug"] == "comp-org" for row in comp["recent_org_exports"])


def test_operational_alerts_and_backup_drill_endpoint(settings):
    # Through the fixture, not @override_settings: mixing the two leaves this cache switched on
    # for every later test in the process.
    settings.CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": f"staff-{uuid.uuid4()}",
        }
    }
    settings.ENFORCE_STAFF_MFA = False
    ops = make_staff_user("alerts-ops@example.com", group="ops")
    for _ in range(10):
        record_security_event("cross_org_404")
    record_security_event("rls_error")

    as_app_role()
    client = Client()
    client.force_login(ops)

    ov_before = client.get("/api/staff/overview/").json()
    codes = {a["code"] for a in ov_before["operational_alerts"]}
    assert "rls_error" in codes
    assert "cross_org_probing" in codes
    assert "backup_drill_due" in codes
    assert ov_before["rls_errors_24h"] >= 1

    drill = client.post(
        "/api/staff/ops/backup-drill/",
        data={"reason": "Restored pg16 snapshot to staging-verify with parity ok"},
        content_type="application/json",
    )
    assert drill.status_code == 201
    assert drill.json()["action"] == "staff.ops.backup_restore_verified"

    ov_after = client.get("/api/staff/overview/").json()
    assert ov_after["last_backup_restore_at"] is not None
    assert "backup_drill_due" not in {a["code"] for a in ov_after["operational_alerts"]}
