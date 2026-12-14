"""Tests for internal Admin Portal APIs, rollups, flags, and security (AP-06 to AP-17)."""

import uuid
from decimal import Decimal

import pytest
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.db import connection
from django.test import Client
from django.utils import timezone
from tests.support import Browser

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
from apps.core.tenancy import org_scope
from apps.files.models import FileState, StoredFile
from apps.staff.models import OrgUsageRollup
from apps.staff.tasks import rollup_org_usage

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
    assert (
        ops_client.patch(
            f"/api/staff/orgs/{org.id}/",
            data='{"suspended": true, "reason": "Abuse investigation hold"}',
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
