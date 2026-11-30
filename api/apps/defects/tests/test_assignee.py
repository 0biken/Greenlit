"""Developer assignee (FR-DEF-06), the project manager role, release deadlines (FR-RPT-05) and
the Live stage's regression runs (FR-ORG-05). Tasks M11-01 to M11-04."""

from datetime import timedelta

import pytest
from django.utils import timezone
from tests.lab import Lab

from apps.core.models import AuditEvent, Project, Role
from apps.defects.models import Defect
from apps.inbox.models import Notification, NotificationLevel
from apps.inbox.services import inbox
from apps.plans import services as plans
from apps.runs.models import CaseResult, Release

pytestmark = pytest.mark.django_db
BASE = "/api/projects/lab/defects/"


@pytest.fixture
def lab():
    return Lab()


def assign(lab, user, defect, assignee):
    body = {"assignee_id": str(assignee.pk) if assignee else None}
    return lab.call(user, "post", f"{BASE}{defect.display_no}/assign/", body)


def groups_for(lab, user):
    membership = lab.membership(user)
    with lab.scope():
        return [i["group"] for i in inbox(membership)["items"]]


# --- Assignee --------------------------------------------------------------------------------


def test_a_lead_assigns_a_developer_who_is_told_once_and_sees_it(lab):
    d = lab.defect()
    response = assign(lab, lab.lead, d, lab.developer)
    assert response.status_code == 200, response.content
    data = response.json()
    assert data["assignee_id"] == str(lab.developer.pk)
    assert data["assignee_name"] == "developer"
    assert data["history"][0]["text"] == "assigned it"
    assert assign(lab, lab.lead, d, lab.developer).status_code == 200  # same person again
    with lab.scope():
        told = Notification.objects.filter(
            user=lab.developer, level=NotificationLevel.ASSIGNED, target_id=d.pk
        )
        assert told.count() == 1
        assert AuditEvent.objects.filter(action="defect.assigned").count() == 1
    assert "assigned" in groups_for(lab, lab.developer)
    assert "assigned" not in groups_for(lab, lab.lead)


def test_a_project_manager_can_assign_but_a_tester_cannot(lab):
    pm = lab.users[Role.PM]
    d = lab.defect()
    assert assign(lab, lab.tester, d, lab.developer).status_code == 403
    assert assign(lab, pm, d, lab.developer).status_code == 200


def test_the_assignee_must_be_able_to_fix_and_be_on_the_project(lab):
    d = lab.defect()
    assert assign(lab, lab.lead, d, lab.viewer).status_code == 400  # cannot set Fixed
    assert assign(lab, lab.lead, d, lab.users[Role.PM]).status_code == 400  # PM never fixes
    stranger = Lab(slug="other", key="OTH").developer
    assert assign(lab, lab.lead, d, stranger).status_code == 400
    with lab.scope():
        assert Defect.objects.get(pk=d.pk).assignee_id is None


def test_filing_with_an_assignee_tells_them_and_clearing_it_works(lab):
    body = {"title": "Cart total wrong", "assignee_id": str(lab.developer.pk), "area": "Cart"}
    response = lab.call(lab.users[Role.PM], "post", BASE, body)
    assert response.status_code == 201, response.content
    assert response.json()["area"] == "Cart"
    with lab.scope():
        d = Defect.objects.get()
        assert Notification.objects.filter(user=lab.developer, target_id=d.pk).exists()
    assert assign(lab, lab.lead, d, None).json()["assignee_id"] is None


def test_a_fixed_defect_leaves_the_assigned_group(lab):
    d = lab.defect()
    assign(lab, lab.lead, d, lab.developer)
    lab.set(d, "fixed")
    assert "assigned" not in groups_for(lab, lab.developer)


def test_aging_reaches_the_assignee(lab):
    d = lab.defect()
    assign(lab, lab.lead, d, lab.developer)
    lab.backdate(d, created_at=timezone.now() - timedelta(days=30))
    assert "aging_defects" in groups_for(lab, lab.developer)


# --- Project manager -------------------------------------------------------------------------


def test_a_project_manager_files_but_never_records_results_or_verifies(lab):
    pm = lab.users[Role.PM]
    assert lab.call(pm, "post", BASE, {"title": "Seen in demo"}).status_code == 201
    d = lab.defect()
    lab.set(d, "fixed")
    retest = {"outcome": "passed", "evidence_file_ids": [str(lab.file().pk)]}
    assert lab.call(pm, "post", f"{BASE}{d.display_no}/retests/", retest).status_code == 403
    assert lab.call(pm, "post", f"{BASE}{d.display_no}/fixed/", {}).status_code == 403


# --- Release deadline ------------------------------------------------------------------------


def test_a_project_manager_moves_the_deadline_and_it_is_logged(lab):
    lab.release("2.0", due_in_days=3)
    path = "/api/projects/lab/releases/2.0/"
    new_due = (timezone.localdate() + timedelta(days=10)).isoformat()
    response = lab.call(lab.users[Role.PM], "patch", path, {"due": new_due})
    assert response.status_code == 200, response.content
    data = response.json()
    assert (data["due"], data["days_left"], data["can_edit"]) == (new_due, 10, True)
    assert lab.call(lab.tester, "get", path).json()["can_edit"] is False
    assert lab.call(lab.tester, "patch", path, {"due": new_due}).status_code == 403
    with lab.scope():
        assert AuditEvent.objects.filter(action="release.updated").exists()


def test_a_release_name_must_stay_unique_and_a_settled_release_is_fixed(lab):
    lab.release("2.0")
    lab.release("2.1")
    path = "/api/projects/lab/releases/2.0/"
    assert lab.call(lab.lead, "patch", path, {"version": "2.1"}).status_code == 400
    with lab.scope():
        Release.objects.filter(name="2.0").update(state="cancelled")
    assert lab.call(lab.lead, "patch", path, {"due": None}).status_code == 400


def test_testers_no_longer_create_releases(lab):
    path = "/api/projects/lab/releases/"
    assert lab.call(lab.tester, "post", path, {"version": "3.0"}).status_code == 403
    assert lab.call(lab.users[Role.PM], "post", path, {"version": "3.0"}).status_code == 201


# --- Stage and regression --------------------------------------------------------------------


def _plan_with_one_regression_case(lab):
    with lab.scope():
        plan = plans.create_plan(lab.project, lab.lead, title="Checkout")
        draft = plans.draft_of(plan)
        plans.add_case(
            draft, lab.lead, title="Pay", steps=["Pay"], expected="Paid.", regression=True
        )
        plans.add_case(draft, lab.lead, title="Refund", steps=["Refund"], expected="Refunded.")
        plans.approve(draft, lab.lead)
    return plan


def test_a_live_project_reruns_its_regression_cases_by_default(lab):
    plan = _plan_with_one_regression_case(lab)
    lab.release("2.0")
    path = "/api/projects/lab/runs/"
    body = {"plan": plan.display_no, "release": "2.0"}
    response = lab.call(lab.tester, "post", path, body)
    assert response.status_code == 201
    with lab.scope():
        assert CaseResult.objects.count() == 2  # Pre-launch runs everything
        Project.objects.filter(pk=lab.project.pk).update(settings={"stage": "live"})
    assert lab.call(lab.tester, "post", path, body).status_code == 201
    with lab.scope():
        assert CaseResult.objects.count() == 3  # Live adds only the regression case
    full = {**body, "scope": "all"}
    assert lab.call(lab.tester, "post", path, full).status_code == 201
    with lab.scope():
        assert CaseResult.objects.count() == 5


def test_the_stage_setting_is_validated(lab):
    path = "/api/projects/lab/"
    bad = lab.call(lab.owner, "patch", path, {"settings": {"stage": "beta"}})
    assert bad.status_code == 400
    good = lab.call(lab.owner, "patch", path, {"settings": {"stage": "live"}})
    assert good.status_code == 200, good.content
