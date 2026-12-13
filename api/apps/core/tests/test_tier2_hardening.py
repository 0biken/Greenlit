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
