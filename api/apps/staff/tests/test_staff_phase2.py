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

from apps.core.models import (
    AuditEvent,
    Job,
    JobState,
    Membership,
    MembershipStatus,
    Organisation,
    Role,
    StaffAuditEvent,
    User,
)
from apps.core.tenancy import org_scope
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
        assert AuditEvent.objects.filter(
            org_id=org.id, action="organisation.restored"
        ).exists()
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


def test_grant_ai_credits_and_notify_org_export(settings):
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
