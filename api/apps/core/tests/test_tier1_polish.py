"""Tests for Tier 1 launch polish: PATCH /api/me/, GET /api/ai/usage/, and assignment emails."""

import pytest
from django.core import mail
from django.test import Client

from apps.ai.models import AiCall, CallOutcome
from apps.core.models import Membership, MembershipStatus, Role, User
from apps.core.services import create_organisation
from apps.core.tenancy import org_scope

pytestmark = pytest.mark.django_db


def test_patch_me_updates_name_and_time_zone():
    user = User.objects.create_user("profile@example.test", "x" * 14, name="Old Name")
    client = Client()
    client.force_login(user)

    res = client.patch(
        "/api/me/",
        data={"name": "Ada Okafor", "time_zone": "Africa/Lagos"},
        content_type="application/json",
    )
    assert res.status_code == 200
    body = res.json()
    assert body["name"] == "Ada Okafor"
    assert body["time_zone"] == "Africa/Lagos"

    bad = client.patch(
        "/api/me/",
        data={"time_zone": "Mars/Olympus"},
        content_type="application/json",
    )
    assert bad.status_code == 400


def test_ai_usage_returns_monthly_totals_and_feature_breakdown():
    owner = User.objects.create_user("ai-owner@example.test", "x" * 14, name="Owner")
    org = create_organisation(owner, "AI Usage Org", "ai-usage-org")

    with org_scope(org.pk, owner.pk):
        AiCall.objects.create(
            org_id=org.pk,
            feature="draft_requirements",
            model="gemini-flash-latest",
            tokens_in=600,
            tokens_out=400,
            outcome=CallOutcome.SUCCEEDED,
        )
        AiCall.objects.create(
            org_id=org.pk,
            feature="draft_defect",
            model="gemini-flash-latest",
            tokens_in=300,
            tokens_out=200,
            outcome=CallOutcome.SUCCEEDED,
        )

    client = Client()
    client.force_login(owner)
    res = client.get("/api/ai/usage/", headers={"X-Org": org.slug})
    assert res.status_code == 200
    body = res.json()
    assert body["used"] >= 2
    assert body["allowance"] > 0
    assert body["left"] == max(body["allowance"] - body["used"], 0)
    features = {row["feature"]: row for row in body["by_feature"]}
    assert features["draft_requirements"]["calls"] == 1
    assert features["draft_defect"]["calls"] == 1


def test_defect_assignment_sends_email_unless_address_undeliverable():
    from apps.core.models import Project, ProjectMember
    from apps.defects import status as defect_status

    lead = User.objects.create_user("lead-email@example.test", "x" * 14, name="Lead")
    dev = User.objects.create_user("dev-email@example.test", "x" * 14, name="Dev")
    org = create_organisation(lead, "Assign Email Org", "assign-email-org")

    with org_scope(org.pk, lead.pk):
        Membership.objects.create(
            org_id=org.pk, user=dev, role=Role.DEVELOPER, status=MembershipStatus.ACTIVE
        )
        project = Project.objects.create(org_id=org.pk, key="MAIL", name="Mail Project")
        ProjectMember.objects.create(org_id=org.pk, project=project, user=dev)
        defect = defect_status.create_defect(
            project,
            lead,
            title="Checkout button fails",
            steps="Secret internal steps that must not leak in email",
            actual="Nothing happens",
        )
        mail.outbox.clear()
        defect_status.assign_defect(defect, lead, dev)

    assert len(mail.outbox) == 1
    sent = mail.outbox[0]
    assert sent.to == ["dev-email@example.test"]
    assert "BUG-1" in sent.subject
    assert "Checkout button fails" in sent.body
    assert "Secret internal steps" not in sent.body

    # Undeliverable addresses are skipped silently.
    dev.email_delivery_blocked_address = dev.email
    dev.save(update_fields=["email_delivery_blocked_address"])
    mail.outbox.clear()
    with org_scope(org.pk, lead.pk):
        defect_status.assign_defect(defect, lead, None)
        defect_status.assign_defect(defect, lead, dev)
    assert len(mail.outbox) == 0
