"""Tests for Tier 2 hardening: search (M9-01), QA metrics (M6-09), and exports (M9-08)."""

from datetime import date

import pytest
from django.test import Client

from apps.core.models import Membership, MembershipStatus, Project, ProjectMember, Role, User
from apps.core.services import create_organisation
from apps.core.tenancy import org_scope
from apps.defects import status as defect_status
from apps.requirements.services import create_requirement
from apps.runs.models import Release

pytestmark = pytest.mark.django_db


def test_global_search_is_org_and_project_scoped():
    alpha_owner = User.objects.create_user("alpha-s@example.test", "x" * 14, name="Alpha Owner")
    alpha_qa = User.objects.create_user("alpha-qa@example.test", "x" * 14, name="Alpha QA")
    bravo_owner = User.objects.create_user("bravo-s@example.test", "x" * 14, name="Bravo Owner")

    alpha = create_organisation(alpha_owner, "Alpha Search", "alpha-search")
    bravo = create_organisation(bravo_owner, "Bravo Search", "bravo-search")

    with org_scope(alpha.pk, alpha_owner.pk):
        Membership.objects.create(
            org_id=alpha.pk, user=alpha_qa, role=Role.QA_ENGINEER, status=MembershipStatus.ACTIVE
        )
        p_pub = Project.objects.create(org_id=alpha.pk, key="PUB", name="Public Project")
        p_priv = Project.objects.create(org_id=alpha.pk, key="PRIV", name="Private Project")
        ProjectMember.objects.create(org_id=alpha.pk, project=p_pub, user=alpha_qa)

        create_requirement(p_pub, alpha_owner, title="UniqueToken checkout flow", text="Checkout")
        defect_status.create_defect(p_priv, alpha_owner, title="UniqueToken hidden bug")

    with org_scope(bravo.pk, bravo_owner.pk):
        p_bravo = Project.objects.create(org_id=bravo.pk, key="BRV", name="Bravo Project")
        defect_status.create_defect(p_bravo, bravo_owner, title="UniqueToken bravo secret")

    # Alpha QA sees only PUB (not PRIV, not Bravo)
    client = Client()
    client.force_login(alpha_qa)
    res = client.get("/api/search/?q=UniqueToken", headers={"X-Org": alpha.slug})
    assert res.status_code == 200
    rows = res.json()
    assert len(rows) == 1
    assert rows[0]["project_key"] == "PUB"
    assert rows[0]["display_id"] == "REQ-1"


def test_project_metrics_and_exports(settings):
    settings.FEATURE_FLAGS = ["all"]
    owner = User.objects.create_user("metrics-owner@example.test", "x" * 14, name="Metrics Owner")
    org = create_organisation(owner, "Metrics Org", "metrics-org")

    with org_scope(org.pk, owner.pk):
        project = Project.objects.create(org_id=org.pk, key="MET", name="Metrics Project")
        d1 = defect_status.create_defect(project, owner, title="Fixed defect")
        defect_status.set_tracker_status(d1, owner, "fixed")
        create_requirement(project, owner, title="Exported requirement", text="Text")
        Release.objects.create(
            org_id=org.pk, project=project, name="1.0.0", target_date=date(2027, 1, 31)
        )

    client = Client()
    client.force_login(owner)

    m = client.get("/api/projects/MET/metrics/", headers={"X-Org": org.slug})
    assert m.status_code == 200
    body = m.json()
    assert body["open_defects"] == 1
    assert body["awaiting_retest"] == 1
    assert body["escaped_closures"] == 0

    me_exp = client.get("/api/me/export/")
    assert me_exp.status_code == 200
    assert me_exp.json()["records"]["user"]["email"] == "metrics-owner@example.test"

    org_exp = client.get("/api/org/export/", headers={"X-Org": org.slug})
    assert org_exp.status_code == 200
    records = org_exp.json()["records"]
    assert records["organisation"]["slug"] == "metrics-org"
    assert records["projects"][0]["stage"] == "pre_launch"
    assert records["requirements"][0]["display_id"] == "REQ-1"
    assert records["releases"][0]["deadline"] == "2027-01-31"
    assert records["audit_log"][0]["at"]


def test_escaped_closures_retest_lag_and_72h_reminder_rate():
    from datetime import timedelta
    from unittest.mock import patch

    from django.utils import timezone

    from apps.defects.models import QaStatus, RetestOutcome, TrackerStatus
    from apps.files.models import StoredFile
    from apps.inbox.models import Notification, NotificationLevel

    owner = User.objects.create_user("lag-owner@example.test", "x" * 14, name="Lag Owner")
    qa = User.objects.create_user("lag-qa@example.test", "x" * 14, name="Lag QA")
    org = create_organisation(owner, "Lag Org", "lag-org")
    now = timezone.now()

    with org_scope(org.pk, owner.pk):
        Membership.objects.create(
            org_id=org.pk, user=qa, role=Role.QA_ENGINEER, status=MembershipStatus.ACTIVE
        )
        project = Project.objects.create(org_id=org.pk, key="LAG", name="Lag Project")
        ev = StoredFile.objects.create(
            org_id=org.pk,
            project=project,
            kind="evidence",
            original_name="proof.png",
            storage_key=f"{org.pk}/{project.pk}/proof",
            declared_mime="image/png",
            size_bytes=128,
            state="available",
            created_by=qa,
        )
        # 1) Escaped closure: closed without verification (NOT_RETESTED)
        d_unverified = defect_status.create_defect(project, owner, title="Closed without retest")
        defect_status.set_tracker_status(d_unverified, owner, TrackerStatus.CLOSED)

        # 2) Escaped closure: closed after failed retest (RETEST_FAILED)
        d_failed = defect_status.create_defect(project, owner, title="Closed with failed retest")
        with patch("apps.defects.status.enqueue"):
            defect_status.set_tracker_status(d_failed, owner, TrackerStatus.FIXED)
            defect_status.record_retest(
                d_failed, qa, outcome=RetestOutcome.FAILED, evidence_file_ids=[ev.pk]
            )
            defect_status.set_tracker_status(d_failed, owner, TrackerStatus.CLOSED)

        # 3) Verified closure + reminder acted on within 4 hours (NOT an escaped closure)
        d_verified = defect_status.create_defect(project, owner, title="Properly verified")
        Notification.objects.create(
            org_id=org.pk,
            user=owner,
            level=NotificationLevel.FIRST,
            target_type="defect",
            target_id=d_verified.pk,
            cycle="c1",
            sent_at=now - timedelta(hours=10),
        )
        defect_status.set_tracker_status(d_verified, owner, TrackerStatus.FIXED)
        d_verified.fixed_at = now - timedelta(hours=6)
        d_verified.save(update_fields=["fixed_at"])
        defect_status.record_retest(
            d_verified, qa, outcome=RetestOutcome.PASSED, evidence_file_ids=[ev.pk]
        )
        d_verified.refresh_from_db()
        assert d_verified.qa_status == QaStatus.VERIFIED
        defect_status.set_tracker_status(d_verified, owner, TrackerStatus.CLOSED)

    client = Client()
    client.force_login(owner)
    res = client.get("/api/projects/LAG/metrics/", headers={"X-Org": org.slug})
    assert res.status_code == 200
    body = res.json()
    assert body["escaped_closures"] == 2
    assert body["verified_defects"] == 1
    assert body["avg_retest_lag_hours"] is not None and body["avg_retest_lag_hours"] >= 0
    assert body["reminder_action_rate_72h"] == 100.0
