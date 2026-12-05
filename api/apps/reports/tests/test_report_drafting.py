"""AI release report (F5), recommendations (F8, FR-RPT-06), the report template (FR-RPT-07)
and the report editor (M8-04, M8-05)."""

import pytest
from tests.lab import Lab

from apps.ai.models import AiDroppedItem
from apps.ai.tests.fakes import SCRIPTED, Scripted
from apps.changes.models import ChangeRequest, ChangeState, ChangeTask, TaskKind, TaskState
from apps.core.choices import ReviewState
from apps.core.models import AuditEvent, Role
from apps.reports.models import Report, ReportState
from apps.reports.templates import RELEASE_REPORT

pytestmark = pytest.mark.django_db
R = "/api/projects/lab/releases/1.0"


@pytest.fixture
def lab(settings, django_capture_on_commit_callbacks):
    settings.AI_PROVIDER = SCRIPTED
    Scripted.script()
    lab = Lab()
    lab.commits = django_capture_on_commit_callbacks
    return lab


def blocked_release(lab):
    """Release 1.0: one plan run with a pass and a filed failure, and a fix waiting for retest."""
    release = lab.release("1.0", due_in_days=2)
    req = lab.requirement("Pay by card")
    _, version, _ = lab.plan(cases=[("Pays", [req]), ("Refunds", [req])])
    _, results = lab.run(release, version, ["passed", "failed"])
    bug = lab.defect("Refund fails", result=results[1], release=release)
    lab.set(bug, "fixed")
    return release


def draft(lab, user=None):
    with lab.commits(execute=True):
        return lab.call(user or lab.lead, "post", f"{R}/report/draft/")


def report_of(lab, user=None):
    return lab.call(user or lab.viewer, "get", f"{R}/").json()["report"]


# --- Template ---------------------------------------------------------------------------------


def test_greenlits_own_report_follows_the_release_template(lab):
    blocked_release(lab)
    report = report_of(lab)
    assert (report["template"], report["origin"], report["state"]) == (
        "release_report",
        "greenlit",
        "draft",
    )
    keys = [s["key"] for s in report["sections"]]
    order = [s.key for s in RELEASE_REPORT.sections]
    assert keys == [k for k in order if k in keys]
    assert keys[0] == "results"
    assert "Not ready yet. 1 blocker remains." in report["summary"]
    risks = next(s for s in report["sections"] if s["key"] == "risks")
    assert any("due in 2 days" in line["text"] for line in risks["lines"])


# --- AI draft ---------------------------------------------------------------------------------


def test_a_lead_drafts_the_report_with_ai_and_every_line_cites_records(lab):
    blocked_release(lab)
    response = draft(lab)
    assert response.status_code == 200, response.content
    report = report_of(lab)
    assert (report["origin"], report["display_id"], report["stale"]) == ("ai", "RPT-001", False)
    assert report["job"]["state"] == "succeeded"
    for section in report["sections"]:
        for line in section["lines"]:
            assert line["refs"], line
    with lab.scope():
        assert AuditEvent.objects.filter(action="report.drafted").exists()


def test_a_project_manager_may_draft_and_a_tester_may_not(lab):
    blocked_release(lab)
    assert draft(lab, lab.tester).status_code == 403
    assert draft(lab, lab.users[Role.PM]).status_code == 200


def test_invented_numbers_unknown_ids_and_ship_talk_are_dropped(lab):
    blocked_release(lab)
    summary = report_of(lab)["summary"]  # Greenlit's own, so the summary passes its check
    Scripted.script(
        {
            "summary": summary,
            "sections": [
                {
                    "key": "results",
                    "lines": [
                        {"text": "Checkout: 1 of 2 cases passed in RUN-001.", "refs": ["RUN-001"]},
                        {"text": "Checkout: 97 of 2 cases passed.", "refs": ["RUN-001"]},
                        {"text": "BUG-77 blocks payments.", "refs": ["BUG-77"]},
                        {"text": "RUN-001 is good to go, ready to ship.", "refs": ["RUN-001"]},
                    ],
                }
            ],
            "gaps": [],
        },
        {"lines": [{"text": "Retest BUG-1 first.", "refs": ["BUG-1"]}], "gaps": []},
    )
    draft(lab)
    report = report_of(lab)
    results = next(s for s in report["sections"] if s["key"] == "results")
    assert [line["text"] for line in results["lines"]] == [
        "Checkout: 1 of 2 cases passed in RUN-001."
    ]
    with lab.scope():
        reasons = sorted(AiDroppedItem.objects.values_list("reason", flat=True))
    assert reasons == ["ship_wording", "unknown_id", "wrong_number"]


def test_a_summary_that_calls_a_blocked_release_ready_drops_the_whole_report(lab):
    blocked_release(lab)
    Scripted.script(
        {"summary": "Ready. All good.", "sections": [], "gaps": []},
        {"lines": [], "gaps": []},
    )
    draft(lab)
    report = report_of(lab)
    assert report["origin"] == "greenlit"
    assert "did not match the records" in report["notice"]
    assert "Not ready yet" in report["summary"]


# --- Editing, staleness, sign-off --------------------------------------------------------------


def test_a_person_edits_the_draft_but_cannot_cite_records_outside_the_release(lab):
    blocked_release(lab)
    draft(lab)
    report = report_of(lab)
    sections = [
        {"key": s["key"], "heading": s["heading"], "lines": s["lines"]} for s in report["sections"]
    ]
    sections[0]["lines"][0]["text"] = "Checkout ran once; one case is still failing."
    body = {"summary": "Not ready yet. One fix waits for its retest.", "sections": sections}
    response = lab.call(lab.lead, "patch", f"{R}/report/", body)
    assert response.status_code == 200, response.content
    edited = response.json()["report"]
    assert (edited["origin"], edited["edited_by"]) == ("human", "qa_lead")
    sections[0]["lines"][0]["refs"] = ["BUG-404"]
    assert lab.call(lab.lead, "patch", f"{R}/report/", body).status_code == 400


def test_a_stale_draft_cannot_be_signed_until_redrafted_or_discarded(lab):
    release = blocked_release(lab)
    draft(lab)
    lab.defect("Another one", release=release)  # the facts change
    assert report_of(lab)["stale"] is True
    signed = lab.call(lab.lead, "post", f"{R}/sign-off/", {"reason": "Client accepts the risk"})
    assert signed.status_code == 400
    assert lab.call(lab.lead, "delete", f"{R}/report/").status_code == 200
    assert report_of(lab)["origin"] == "greenlit"
    signed = lab.call(lab.lead, "post", f"{R}/sign-off/", {"reason": "Client accepts the risk"})
    assert signed.status_code == 200, signed.content


def test_signing_a_draft_freezes_that_same_report(lab):
    blocked_release(lab)
    draft(lab)
    signed = lab.call(lab.lead, "post", f"{R}/sign-off/", {"reason": "Client accepts the risk"})
    assert signed.status_code == 200, signed.content
    report = signed.json()["report"]
    assert (report["state"], report["display_id"], report["origin"]) == ("signed", "RPT-001", "ai")
    with lab.scope():
        assert Report.objects.get().state == ReportState.SIGNED
    assert lab.call(lab.lead, "post", f"{R}/report/draft/").status_code == 400


# --- Recommendations ---------------------------------------------------------------------------


def test_recommendations_put_blockers_first_then_the_deadline(lab):
    blocked_release(lab)
    rows = lab.call(lab.viewer, "get", "/api/projects/lab/recommendations/?release=1.0").json()
    kinds = [r["kind"] for r in rows]
    assert kinds[0] == "needs_retest"
    assert "deadline" in kinds
    assert kinds.index("deadline") > kinds.index("needs_retest")
    deadline = next(r for r in rows if r["kind"] == "deadline")
    assert "due in 2 days" in deadline["text"]
    project = lab.call(lab.viewer, "get", "/api/projects/lab/recommendations/").json()
    assert [r["rank"] for r in project] == sorted(r["rank"] for r in project)


def test_open_approved_change_tasks_are_release_risks_and_recommendations(lab):
    release = lab.release("1.0")
    with lab.scope():
        change = ChangeRequest.objects.create(
            org_id=lab.id,
            project=lab.project,
            release=release,
            display_no=1,
            title="Support account credits",
            description="Allow credits during checkout.",
            raised_by=lab.lead,
            state=ChangeState.APPROVED,
        )
        ChangeTask.objects.create(
            org_id=lab.id,
            change_request=change,
            position=1,
            kind=TaskKind.DEV_TASK,
            title="Apply account credit at checkout",
            review_state=ReviewState.ACCEPTED,
            state=TaskState.TODO,
        )

    detail = lab.call(lab.viewer, "get", f"{R}/").json()
    assert detail["readiness"] == "ready"  # a risk is reported without changing blocker rules
    assert detail["risks"] == [
        {"display_id": "CR-1", "title": "Apply account credit at checkout", "kind": "change_task"}
    ]
    report_risks = next(s for s in detail["report"]["sections"] if s["key"] == "risks")
    assert report_risks["lines"][0]["text"] == (
        "CR-1 has an open change task: Apply account credit at checkout."
    )

    recommendations = lab.call(
        lab.viewer, "get", "/api/projects/lab/recommendations/?release=1.0"
    ).json()
    change_rec = next(row for row in recommendations if row["kind"] == "change_task")
    assert change_rec["release"] == "1.0"
    assert change_rec["refs"] == ["CR-1"]
