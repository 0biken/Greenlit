"""Tests for internal Admin Portal APIs, rollups, flags, and security (AP-06 to AP-17)."""

import uuid
from decimal import Decimal

import pytest
from django.contrib.auth.models import Group
from django.core import mail
from django.core.management import call_command
from django.db import connection
from django.test import Client
from django.utils import timezone
from tests.support import Browser, latest_link_key

from apps.ai.models import AiCall, CallOutcome
from apps.core.flags import is_enabled
from apps.core.models import (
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
from apps.core.services import accept_invitation
from apps.core.tenancy import org_scope
from apps.defects import status as defect_status
from apps.files.models import FileState, StoredFile
from apps.inbox.models import Notification, NotificationLevel
from apps.plans import services as plans
from apps.sources import services as sources
from apps.staff.models import OrgUsageRollup
from apps.staff.tasks import rollup_org_usage, run_usage_rollup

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


# --- Access control & MFA ---------------------------------------------------------------------


def test_anonymous_and_non_staff_receive_404_on_all_staff_routes():
    org = make_org("Hidden Org", "hidden-org")
    regular = User.objects.create_user("tenant@example.com", "x" * 14)
    with org_scope(org.id, regular.pk):
        Membership.objects.create(
            org_id=org.id, user=regular, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )

    as_app_role()
    anon = Client()
    assert anon.get("/api/staff/overview/").status_code == 404

    client = Client()
    client.force_login(regular)
    for path in (
        "/api/staff/overview/",
        "/api/staff/orgs/",
        f"/api/staff/orgs/{org.id}/",
        f"/api/staff/orgs/{org.id}/ai-controls/",
        f"/api/staff/orgs/{org.id}/flags/",
        "/api/staff/jobs/",
        "/api/staff/users/",
        "/api/staff/audit/",
    ):
        assert client.get(path).status_code == 404


def test_staff_without_totp_gets_403_mfa_required_until_enrolled(settings):
    settings.ENFORCE_STAFF_MFA = True
    browser = Browser()
    browser.sign_up_and_in("staffmfa-api@example.com")
    user = User.objects.get(email="staffmfa-api@example.com")
    user.is_staff = True
    user.is_superuser = True
    user.save(update_fields=["is_staff", "is_superuser"])

    me_before = browser.api("get", "/api/me/").json()
    assert me_before["is_staff"] is True
    assert me_before["needs_staff_mfa"] is True
    assert me_before["staff_roles"] == ["superadmin"]

    blocked = browser.api("get", "/api/staff/overview/")
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "mfa_required"

    browser.enrol_totp()
    assert browser.api("get", "/api/me/").json()["needs_staff_mfa"] is False
    assert browser.api("get", "/api/staff/overview/").status_code == 200


def test_staff_role_groups_enforce_matrix(settings):
    settings.ENFORCE_STAFF_MFA = False
    org = make_org("Role Test Org", "role-test-org")
    readonly = make_staff_user("ro@example.com", group="readonly")
    billing = make_staff_user("bill@example.com", group="billing")
    ops = make_staff_user("ops-user@example.com", group="ops")

    as_app_role()

    ro_client = Client()
    ro_client.force_login(readonly)
    assert ro_client.get("/api/staff/overview/").status_code == 200
    assert ro_client.get("/api/staff/audit/").status_code == 200
    assert (
        ro_client.patch(
            f"/api/staff/orgs/{org.id}/ai-controls/",
            data='{"ai_enabled": false, "reason": "Readonly should be denied"}',
            content_type="application/json",
        ).status_code
        == 403
    )

    bill_client = Client()
    bill_client.force_login(billing)
    assert (
        bill_client.patch(
            f"/api/staff/orgs/{org.id}/",
            data='{"plan_tier": "team", "is_comped": true, "reason": "Billing tier upgrade"}',
            content_type="application/json",
        ).status_code
        == 200
    )
    # Billing cannot suspend orgs
    assert (
        bill_client.patch(
            f"/api/staff/orgs/{org.id}/",
            data='{"suspended": true, "reason": "Billing cannot suspend"}',
            content_type="application/json",
        ).status_code
        == 403
    )

    ops_client = Client()
    ops_client.force_login(ops)
    # Suspension is typed-slug confirmed, like soft-delete (FR-AP-02).
    unconfirmed = ops_client.patch(
        f"/api/staff/orgs/{org.id}/",
        data='{"suspended": true, "reason": "Abuse investigation hold"}',
        content_type="application/json",
    )
    assert unconfirmed.status_code == 400
    assert unconfirmed.json()["code"] == "slug_mismatch"
    confirmed = ops_client.patch(
        f"/api/staff/orgs/{org.id}/",
        data='{"suspended": true, "confirm_slug": "role-test-org", '
        '"reason": "Abuse investigation hold"}',
        content_type="application/json",
    )
    assert confirmed.status_code == 200
    suspended_at = confirmed.json()["suspended_at"]
    # Sending the same state again changes nothing and needs no confirmation.
    again = ops_client.patch(
        f"/api/staff/orgs/{org.id}/",
        data='{"suspended": true, "reason": "Abuse investigation hold"}',
        content_type="application/json",
    )
    assert again.status_code == 200
    assert again.json()["suspended_at"] == suspended_at


def test_ops_cannot_lock_out_or_sign_out_another_operator(settings):
    settings.ENFORCE_STAFF_MFA = False
    ops = make_staff_user("ops-lockout@example.com", group="ops")
    admin = make_staff_user("admin-lockout@example.com", superuser=True)
    peer = make_staff_user("peer-lockout@example.com", group="readonly")
    customer = User.objects.create_user("customer-lockout@example.com", "x" * 14)

    as_app_role()
    client = Client()
    client.force_login(ops)
    for target in (admin, peer):
        deactivate = client.patch(
            f"/api/staff/users/{target.id}/",
            data={"is_active": False, "reason": "Trying to lock out an operator"},
            content_type="application/json",
        )
        assert deactivate.status_code == 403
        sign_out = client.post(
            f"/api/staff/users/{target.id}/end-sessions/",
            data={"reason": "Trying to sign out an operator"},
            content_type="application/json",
        )
        assert sign_out.status_code == 403
        target.refresh_from_db()
        assert target.is_active
    assert (
        client.patch(
            f"/api/staff/users/{customer.id}/",
            data={"is_active": False, "reason": "Abusive customer account"},
            content_type="application/json",
        ).status_code
        == 200
    )

    admin_client = Client()
    admin_client.force_login(admin)
    assert (
        admin_client.patch(
            f"/api/staff/users/{peer.id}/",
            data={"is_active": False, "reason": "Operator left the company"},
            content_type="application/json",
        ).status_code
        == 200
    )


# --- Onboarding, reason validation & audit trail ---------------------------------------------


def test_beta_onboarding_validates_reason_and_writes_staff_audit(settings):
    settings.ENFORCE_STAFF_MFA = False
    ops = make_staff_user("onboard-ops@example.com", group="ops")
    as_app_role()
    client = Client()
    client.force_login(ops)

    bad = client.post(
        "/api/staff/orgs/",
        data={
            "name": "Beta One",
            "slug": "beta-one",
            "owner_email": "founder@betaone.example",
            "reason": "short",
        },
        content_type="application/json",
    )
    assert bad.status_code == 400

    ok = client.post(
        "/api/staff/orgs/",
        data={
            "name": "Beta One",
            "slug": "beta-one",
            "plan_tier": "design_partner",
            "ai_allowance": 3000,
            "owner_email": "founder@betaone.example",
            "enabled_flags": ["plan", "def"],
            "reason": "Signed DPA with Beta One design partner",
        },
        content_type="application/json",
    )
    assert ok.status_code == 201
    body = ok.json()
    assert body["slug"] == "beta-one"
    assert StaffAuditEvent.objects.filter(
        action="staff.org.onboarded", target_id=body["id"]
    ).exists()


# --- Rollup & per-org flags ------------------------------------------------------------------


def test_usage_rollup_aggregates_ai_and_storage_and_flags_stay_org_scoped(settings):
    settings.ENFORCE_STAFF_MFA = False
    settings.FEATURE_FLAGS = []
    org_a = make_org("Rollup A", "rollup-a")
    org_b = make_org("Rollup B", "rollup-b")
    with org_scope(org_a.id):
        proj = Project.objects.create(org_id=org_a.id, name="Proj", key="RLA")
        AiCall.objects.create(
            org_id=org_a.id,
            feature="draft_requirements",
            model="gemini",
            prompt_version="v1",
            input_hash="h-ok",
            outcome=CallOutcome.OK,
            tokens_in=600,
            tokens_out=400,
            cost_usd=Decimal("0.012500"),
            reply={"secret": "DO_NOT_LEAK_PRD_CONTENT"},
        )
        AiCall.objects.create(
            org_id=org_a.id,
            feature="draft_cases",
            model="gemini",
            prompt_version="v1",
            input_hash="h-reused",
            outcome=CallOutcome.REUSED,
            tokens_in=999,
            tokens_out=999,
            cost_usd=Decimal("9.999999"),
        )
        StoredFile.objects.create(
            org_id=org_a.id,
            project=proj,
            kind="evidence",
            original_name="secret.png",
            storage_key=f"{org_a.id}/{proj.id}/f1",
            declared_mime="image/png",
            size_bytes=4096,
            state=FileState.AVAILABLE,
        )
        Job.objects.create(
            org_id=org_a.id,
            kind="draft_requirements",
            state=JobState.DEAD,
            error="ProviderUnavailable",
        )

    rollup = rollup_org_usage(org_a.id)
    assert rollup.tokens_in == 600
    assert rollup.tokens_out == 400
    assert rollup.cost_usd == Decimal("0.012500")
    assert rollup.call_count == 1
    assert rollup.storage_bytes == 4096
    assert OrgUsageRollup.objects.filter(target_org_id=org_a.id).exists()

    ops = make_staff_user("flags-ops@example.com", group="ops")
    as_app_role()
    client = Client()
    client.force_login(ops)

    res = client.put(
        f"/api/staff/orgs/{org_a.id}/flags/",
        data={"overrides": {"plan": True}, "reason": "Enable plan module for Rollup A beta"},
        content_type="application/json",
    )
    assert res.status_code == 200
    assert is_enabled("plan", org_id=org_a.id) is True
    assert is_enabled("plan", org_id=org_b.id) is False

    # Zero-content verification across staff endpoints
    for path in (
        "/api/staff/overview/",
        "/api/staff/orgs/",
        f"/api/staff/orgs/{org_a.id}/ai-controls/",
        "/api/staff/jobs/?state=dead",
    ):
        resp = client.get(path)
        assert resp.status_code == 200
        text = resp.content.decode()
        assert "DO_NOT_LEAK_PRD_CONTENT" not in text
        assert "secret.png" not in text


def test_staff_user_bounce_clear_and_session_end(settings):
    settings.ENFORCE_STAFF_MFA = False
    ops = make_staff_user("user-ops@example.com", group="ops")
    victim = User.objects.create_user(
        "bounced@example.com",
        "x" * 14,
        email_delivery_blocked_address="bounced@example.com",
        email_delivery_issue="hard_bounce",
        email_delivery_issue_at=timezone.now(),
    )
    as_app_role()
    client = Client()
    client.force_login(ops)

    cleared = client.post(
        f"/api/staff/users/{victim.id}/clear-bounce/",
        data={"reason": "Customer fixed MX records and confirmed inbox"},
        content_type="application/json",
    )
    assert cleared.status_code == 200
    assert cleared.json()["email_delivery_blocked_address"] == ""
    assert (
        client.post(
            f"/api/staff/users/{victim.id}/end-sessions/",
            data={"reason": "Account compromise check"},
            content_type="application/json",
        ).status_code
        == 204
    )


def test_usage_rollup_is_idempotent_and_triggers_80_and_100_alerts(settings):
    settings.ENFORCE_STAFF_MFA = False
    settings.AI_TOKENS_PER_CREDIT = 1000
    owner = User.objects.create_user("rollup-owner@example.com", "x" * 14)
    org = make_org("Alert Org", "alert-org", ai_allowance=10)
    with org_scope(org.id, owner.pk):
        Membership.objects.create(
            org_id=org.id, user=owner, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )
        AiCall.objects.create(
            org_id=org.id,
            feature="draft_requirements",
            model="stub",
            prompt_version="v1",
            input_hash="h-80",
            outcome=CallOutcome.OK,
            tokens_in=5000,
            tokens_out=3000,  # 8 credits = 80%
            cost_usd=Decimal("0.010000"),
        )
        job = Job.objects.create(org_id=org.id, kind="usage_rollup", state=JobState.RUNNING)
        run_usage_rollup(job)
        run_usage_rollup(job)

        assert OrgUsageRollup.objects.filter(target_org_id=org.id).count() == 1
        assert Notification.objects.filter(level=NotificationLevel.AI_80).count() == 1
        assert not Notification.objects.filter(level=NotificationLevel.AI_100).exists()
        assert len(mail.outbox) == 1

        # Push usage to 100%
        AiCall.objects.create(
            org_id=org.id,
            feature="draft_requirements",
            model="stub",
            prompt_version="v1",
            input_hash="h-100",
            outcome=CallOutcome.OK,
            tokens_in=1500,
            tokens_out=500,  # +2 credits => 10 credits = 100%
            cost_usd=Decimal("0.005000"),
        )
        rollup_org_usage(org.id)
        rollup_org_usage(org.id)

        rollup = OrgUsageRollup.objects.get(target_org_id=org.id)
        assert rollup.tokens_in == 6500
        assert rollup.tokens_out == 3500
        assert rollup.call_count == 2
        assert Notification.objects.filter(level=NotificationLevel.AI_80).count() == 1
        assert Notification.objects.filter(level=NotificationLevel.AI_100).count() == 1
        assert len(mail.outbox) == 2


def test_onboarding_owner_invite_and_acceptance_as_app_role(
    settings, django_capture_on_commit_callbacks
):
    settings.ENFORCE_STAFF_MFA = False
    ops = make_staff_user("invite-ops@example.com", group="ops")
    invitee = Browser()
    invitee.sign_up_and_in("new-founder@example.com")
    invitee_user = User.objects.get(email="new-founder@example.com")

    as_app_role()
    client = Client()
    client.force_login(ops)
    with django_capture_on_commit_callbacks(execute=True):
        created = client.post(
            "/api/staff/orgs/",
            data={
                "name": "Partner Beta",
                "slug": "partner-beta",
                "owner_email": "initial@example.com",
                "reason": "Provision design partner workspace",
            },
            content_type="application/json",
        )
    assert created.status_code == 201
    org_id = created.json()["id"]

    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=True):
        reinvited = client.post(
            f"/api/staff/orgs/{org_id}/owner-invite/",
            data={"email": "new-founder@example.com", "reason": "Owner email updated by partner"},
            content_type="application/json",
        )
    assert reinvited.status_code == 204
    token = latest_link_key("invite/")
    membership = accept_invitation(invitee_user, token)
    assert membership.role == Role.OWNER
    assert membership.status == MembershipStatus.ACTIVE


def test_kill_switch_blocks_ai_without_500_on_tenant_reads_and_job_reruns(settings):
    settings.ENFORCE_STAFF_MFA = False
    settings.FEATURE_FLAGS = ["all"]
    ops = make_staff_user("kill-ops@example.com", group="ops")
    owner = User.objects.create_user("kill-owner@example.com", "x" * 14)
    org = make_org("Kill Org", "kill-org", ai_allowance=2000)
    with org_scope(org.id, owner.pk):
        Membership.objects.create(
            org_id=org.id, user=owner, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )
        project = Project.objects.create(org_id=org.id, name="Kill Proj", key="KILL")
        source = sources.create_from_text(
            project, owner, title="Spec", text="TOP_SECRET_PRD_BODY must be verified."
        )
        plan = plans.create_plan(project, owner, title="Kill Plan")
        dead_job = Job.objects.create(
            org_id=org.id,
            kind="draft_requirements",
            state=JobState.DEAD,
            error="ProviderUnavailable",
        )
        defect_status.create_defect(
            project,
            owner,
            title="TOP_SECRET_DEFECT_BODY",
            steps="1. Open page",
            expected="Works",
            actual="Fails",
        )

    as_app_role()
    ops_client = Client()
    ops_client.force_login(ops)

    killed = ops_client.patch(
        f"/api/staff/orgs/{org.id}/ai-controls/",
        data={"ai_enabled": False, "reason": "Emergency kill switch for runaway loop"},
        content_type="application/json",
    )
    assert killed.status_code == 200
    assert killed.json()["ai_enabled"] is False

    owner_client = Client()
    owner_client.force_login(owner)
    src_res = owner_client.get(
        f"/api/projects/KILL/sources/{source.pk}/", headers={"X-Org": org.slug}
    )
    assert src_res.status_code == 200
    assert "disabled" in src_res.json()["allowance_message"].lower()

    draft_res = owner_client.get(
        f"/api/projects/KILL/plans/{plan.display_no}/case-drafts/", headers={"X-Org": org.slug}
    )
    assert draft_res.status_code == 200
    assert "disabled" in draft_res.json()["allowance_message"].lower()

    rerun_res = ops_client.post(
        f"/api/staff/jobs/{dead_job.id}/rerun/",
        data={"org_id": str(org.id), "reason": "Vendor incident resolved, safe retry"},
        content_type="application/json",
    )
    assert rerun_res.status_code == 202
    assert rerun_res.json()["state"] == JobState.QUEUED
    assert rerun_res.json()["attempts"] == 0
    assert StaffAuditEvent.objects.filter(
        action="staff.job.rerun", target_id=str(dead_job.id)
    ).exists()

    # Zero-content & zero-secret check across all staff endpoints
    for path in (
        "/api/staff/overview/",
        "/api/staff/orgs/",
        f"/api/staff/orgs/{org.id}/",
        f"/api/staff/orgs/{org.id}/ai-controls/",
        "/api/staff/jobs/",
        "/api/staff/users/",
        "/api/staff/audit/",
    ):
        resp = ops_client.get(path)
        assert resp.status_code == 200, path
        raw = resp.content.decode()
        assert "TOP_SECRET_DEFECT_BODY" not in raw
        assert "TOP_SECRET_PRD_BODY" not in raw
    for user_row in ops_client.get("/api/staff/users/").json():
        assert "password" not in user_row
        assert "secret" not in user_row


def test_staff_role_matrix_across_endpoints(settings):
    settings.ENFORCE_STAFF_MFA = False
    org = make_org("Matrix Org", "matrix-org")
    with org_scope(org.id):
        job = Job.objects.create(org_id=org.id, kind="scan_file", state=JobState.DEAD)
    target = User.objects.create_user("matrix-target@example.com", "x" * 14)

    readonly = make_staff_user("matrix-ro@example.com", group="readonly")
    billing = make_staff_user("matrix-bill@example.com", group="billing")
    ops = make_staff_user("matrix-ops@example.com", group="ops")
    superadmin = make_staff_user("matrix-sa@example.com", superuser=True)

    as_app_role()
    ro_c, bill_c, ops_c, sa_c = Client(), Client(), Client(), Client()
    ro_c.force_login(readonly)
    bill_c.force_login(billing)
    ops_c.force_login(ops)
    sa_c.force_login(superadmin)

    # Readonly & Billing cannot mutate flags, jobs, users, or onboard orgs
    for c in (ro_c, bill_c):
        assert (
            c.put(
                f"/api/staff/orgs/{org.id}/flags/",
                data={"overrides": {"plan": True}, "reason": "Should be forbidden for role"},
                content_type="application/json",
            ).status_code
            == 403
        )
        assert (
            c.post(
                f"/api/staff/jobs/{job.id}/rerun/",
                data={"org_id": str(org.id), "reason": "Should be forbidden for role"},
                content_type="application/json",
            ).status_code
            == 403
        )
        assert (
            c.patch(
                f"/api/staff/users/{target.id}/",
                data={"is_active": False, "reason": "Should be forbidden for role"},
                content_type="application/json",
            ).status_code
            == 403
        )

    # Ops and superadmin can inspect audit and deactivate users
    assert ops_c.get("/api/staff/audit/").status_code == 200
    assert (
        ops_c.patch(
            f"/api/staff/users/{target.id}/",
            data={"is_active": False, "reason": "Account deactivated during test"},
            content_type="application/json",
        ).status_code
        == 200
    )
    assert sa_c.get("/api/staff/overview/").status_code == 200
