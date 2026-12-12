"""Bugs reported from evidence (FR-DEF-07, FR-DEF-08; AI F6; task M11-08): filed at once as
Needs triage, written up by the AI, counted nowhere and told to no developer until a person
triages them."""

import pytest
from tests.lab import Lab
from tests.support import stored_file

from apps.ai.models import AiDroppedItem
from apps.ai.providers import ProviderUnavailable
from apps.ai.tests.fakes import SCRIPTED, Scripted
from apps.core.choices import Origin, ReviewState
from apps.core.models import Role
from apps.defects import reporting, status
from apps.defects.models import Defect, DefectReviewState, QaStatus, TrackerStatus
from apps.files.models import FileState
from apps.inbox.models import Notification
from apps.inbox.services import inbox
from apps.reports.facts import build_facts

pytestmark = pytest.mark.django_db
BASE = "/api/projects/lab/defects/"


@pytest.fixture
def lab(settings, django_capture_on_commit_callbacks):
    settings.AI_PROVIDER = SCRIPTED
    Scripted.script()
    lab = Lab()
    lab.commits = django_capture_on_commit_callbacks
    return lab


def evidence(lab, name="error.png", *, video=False, size=None, state=FileState.AVAILABLE):
    with lab.scope():
        stored = stored_file(lab.org, lab.project, name)
        changes: dict = {"state": state}
        if video:
            changes.update(detected_type="mp4", declared_mime="video/mp4")
        if size is not None:
            changes["size_bytes"] = size
        type(stored).all_objects.filter(pk=stored.pk).update(**changes)
        stored.refresh_from_db()
    return stored


def report(lab, files, note="Paying with a saved card shows a blank page", user=None, **extra):
    body = {"note": note, "evidence_file_ids": [str(f.pk) for f in files], **extra}
    with lab.commits(execute=True):
        return lab.call(user or lab.tester, "post", f"{BASE}report/", body)


def written(**overrides) -> dict:
    reply = {
        "title": "Saved card payment shows a blank page",
        "steps": ["Add a mug to the basket", "Pay with a saved card"],
        "expected": "The order confirmation is shown.",
        "actual": "A blank white page is shown after pressing Pay.",
        "area": "Checkout",
        "severity": "",
        "severity_reason": "",
        "evidence": [
            {
                "file": "E1",
                "region": {"x": 0.0, "y": 0.1, "width": 1.0, "height": 0.8},
                "at_seconds": None,
                "note": "The blank page.",
            }
        ],
        "duplicates": [],
        "gaps": [],
    }
    reply.update(overrides)
    return reply


def groups_for(lab, user):
    with lab.scope():
        return [i["group"] for i in inbox(lab.membership(user))["items"]]


def test_a_report_files_the_bug_at_once_and_the_ai_writes_it_up(lab):
    Scripted.script(written())
    response = report(lab, [evidence(lab)])
    assert response.status_code == 201, response.content
    data = response.json()
    assert data["display_id"] == "BUG-1"
    assert data["review_state"] == "draft" and data["origin"] == "ai"
    assert data["shown_as"] == "Needs triage" and data["chip"] == "needs_triage"
    assert data["actions"]["triage"] is True and data["actions"]["set_status"] == []
    assert len(data["evidence"]) == 1

    page = lab.call(lab.tester, "get", f"{BASE}1/").json()
    assert page["title"] == "Saved card payment shows a blank page"
    assert page["steps"] == "1. Add a mug to the basket\n2. Pay with a saved card"
    assert page["area"] == "Checkout"
    triage = page["triage"]
    assert triage["state"] == "drafted"
    assert triage["note"] == "Paying with a saved card shows a blank page"
    assert triage["pointers"][0]["label"] == "E1"
    assert triage["severity_suggestion"] == ""

    sent = Scripted.requests[0]
    assert sent.feature == "draft_defect"
    assert [m.label for m in sent.images] == ["E1"]
    assert "Note: Paying with a saved card" in sent.document


def test_a_recording_is_sent_as_a_recording_and_points_to_a_second(lab):
    pointer = {"file": "E1", "region": None, "at_seconds": 12.5, "note": "Spinner never stops."}
    Scripted.script(written(evidence=[pointer]))
    report(lab, [evidence(lab, "bug.mp4", video=True)])
    assert Scripted.requests[0].images[0].mime == "video/mp4"
    with lab.scope():
        defect = Defect.objects.get(display_no=1)
    assert defect.triage["pointers"][0]["at_seconds"] == 12.5


def test_what_the_report_may_contain_is_checked(lab):
    open_bug = lab.defect("Card form freezes")
    Scripted.script(
        written(
            actual="The page goes blank. This is because the token expired.",
            severity="critical",  # no reason given: dropped
            evidence=[
                {"file": "E7", "region": None, "at_seconds": None, "note": "invented"},
                {
                    "file": "E1",
                    "region": {"x": 0.9, "y": 0, "width": 0.5, "height": 0.2},
                    "at_seconds": None,
                    "note": "off the edge",
                },
            ],
            duplicates=["BUG-1", "BUG-99"],
        )
    )
    report(lab, [evidence(lab)])
    with lab.scope():
        defect = Defect.objects.get(display_no=2)
        reasons = sorted(AiDroppedItem.objects.values_list("reason", flat=True))
    assert defect.actual == "The page goes blank."
    assert defect.triage["severity_suggestion"] == ""
    assert defect.triage["pointers"] == []
    assert defect.triage["duplicates"] == [f"BUG-{open_bug.display_no}"]
    assert reasons == [
        "no_severity_reason",
        "outside_image",
        "states_cause",
        "unknown_file",
        "unknown_id",
    ]


def test_a_severity_with_a_reason_is_suggested_not_set(lab):
    Scripted.script(written(severity="critical", severity_reason="The payment fails."))
    report(lab, [evidence(lab)])
    page = lab.call(lab.tester, "get", f"{BASE}1/").json()
    assert page["triage"]["severity_suggestion"] == "critical"
    assert page["severity"] == "medium"  # unchanged until a person triages it


def test_until_triaged_it_counts_nowhere_and_no_developer_hears_of_it(lab):
    release = lab.release()
    report(lab, [evidence(lab)], release=release.name)
    with lab.scope():
        defect = Defect.objects.get(display_no=1)
        facts = build_facts(release)
        assert Notification.objects.filter(user=lab.developer).count() == 0
    assert facts.open_defects == []
    assert "needs_triage" in groups_for(lab, lab.tester)  # the reporter
    assert "needs_triage" in groups_for(lab, lab.users[Role.PM])
    assert "needs_triage" not in groups_for(lab, lab.developer)
    # Nothing moves until triage.
    fixed = lab.call(lab.developer, "post", f"{BASE}1/fixed/")
    assert fixed.status_code == 400
    with lab.scope():
        assert Defect.objects.get(pk=defect.pk).tracker_status == TrackerStatus.OPEN


def test_triage_confirms_it_sets_severity_and_tells_the_developer(lab):
    pm = lab.users[Role.PM]
    report(lab, [evidence(lab)])
    body = {
        "severity": "high",
        "assignee_id": str(lab.developer.pk),
        "title": "Blank page after paying by saved card",
    }
    response = lab.call(pm, "post", f"{BASE}1/triage/", body)
    assert response.status_code == 200, response.content
    data = response.json()
    assert data["review_state"] == "accepted" and data["shown_as"] == "Open"
    assert data["severity"] == "high" and data["title"] == body["title"]
    assert data["history"][0]["text"] == "triaged it as high"
    with lab.scope():
        assert Notification.objects.filter(user=lab.developer).count() == 1
    assert "assigned" in groups_for(lab, lab.developer)
    again = lab.call(pm, "post", f"{BASE}1/triage/", {"severity": "low"})
    assert again.status_code == 400 and again.json()["code"] == "conflict"


def test_a_tester_triages_but_only_a_lead_or_pm_picks_the_developer(lab):
    report(lab, [evidence(lab)])
    body = {"severity": "medium", "assignee_id": str(lab.developer.pk)}
    assert lab.call(lab.tester, "post", f"{BASE}1/triage/", body).status_code == 400
    plain = lab.call(lab.tester, "post", f"{BASE}1/triage/", {"severity": "medium"})
    assert plain.status_code == 200
    assert lab.call(lab.developer, "post", f"{BASE}1/triage/", body).status_code == 403


def test_a_report_can_be_dismissed_and_leaves_the_list(lab):
    report(lab, [evidence(lab)])
    response = lab.call(lab.lead, "post", f"{BASE}1/dismiss/", {"reason": "Same as BUG-3"})
    assert response.status_code == 200
    assert response.json()["shown_as"] == "Not a bug"
    assert lab.call(lab.lead, "get", BASE).json() == []
    dismissed = lab.call(lab.lead, "get", f"{BASE}?state=dismissed").json()
    assert [d["display_id"] for d in dismissed] == ["BUG-1"]


def test_the_suggested_developer_comes_from_who_fixed_that_area(lab):
    with lab.scope():
        old = lab.defect("Old checkout bug")
        Defect.objects.filter(pk=old.pk).update(area="Checkout")
    lab.set(old, TrackerStatus.FIXED, lab.developer)
    Scripted.script(written(area="checkout"))
    report(lab, [evidence(lab)])
    page = lab.call(lab.lead, "get", f"{BASE}2/").json()
    assert page["triage"]["suggested_assignee"]["id"] == str(lab.developer.pk)
    assert page["assignee_id"] is None  # suggested, never set


def test_files_are_checked(lab):
    assert report(lab, []).status_code == 400
    two_videos = [evidence(lab, "a.mp4", video=True), evidence(lab, "b.mp4", video=True)]
    assert report(lab, two_videos).status_code == 400
    big = evidence(lab, "long.mp4", video=True, size=reporting.RECORDING_MAX_BYTES + 1)
    assert report(lab, [big]).status_code == 400
    with lab.scope():
        doc = stored_file(lab.org, lab.project, "prd.png", kind="prd")
    assert report(lab, [doc]).status_code == 400
    other = Lab(slug="other", key="OTH")
    with other.scope():
        theirs = stored_file(other.org, other.project, "x.png")
    assert report(lab, [theirs]).status_code == 400
    with lab.scope():
        assert Defect.objects.count() == 0


def test_it_waits_for_the_scan_then_writes_it_up(lab):
    scanning = evidence(lab, state=FileState.SCANNING)
    report(lab, [scanning])
    with lab.scope():
        defect = Defect.objects.get(display_no=1)
        assert defect.triage["state"] == "waiting"
        type(scanning).all_objects.filter(pk=scanning.pk).update(state=FileState.AVAILABLE)
        scanning.refresh_from_db()
        from apps.defects import jobs

        with lab.commits(execute=True):
            jobs.file_became_available(scanning)
        defect.refresh_from_db()
    assert defect.triage["state"] == "drafted"


def test_when_the_ai_is_unavailable_the_bug_stays_for_triage(lab):
    Scripted.script(*[ProviderUnavailable] * 10)
    report(lab, [evidence(lab)])
    page = lab.call(lab.tester, "get", f"{BASE}1/").json()
    assert page["title"] == "Paying with a saved card shows a blank page"  # from the note
    assert page["triage"]["state"] == "failed"
    assert "could not write up" in page["triage"]["job"]["error"]
    Scripted.script(written())
    with lab.commits(execute=True):
        again = lab.call(lab.tester, "post", f"{BASE}1/write-up/")
    assert again.status_code == 200
    page = lab.call(lab.tester, "get", f"{BASE}1/").json()
    assert page["triage"]["state"] == "drafted"


def test_a_person_s_edits_are_kept_when_the_ai_finishes(lab):
    scanning = evidence(lab, state=FileState.SCANNING)
    report(lab, [scanning])
    edit = lab.call(lab.tester, "patch", f"{BASE}1/", {"title": "My own title"})
    assert edit.status_code == 200
    Scripted.script(written())
    with lab.scope():
        type(scanning).all_objects.filter(pk=scanning.pk).update(state=FileState.AVAILABLE)
        scanning.refresh_from_db()
        from apps.defects import jobs

        with lab.commits(execute=True):
            jobs.file_became_available(scanning)
        defect = Defect.objects.get(display_no=1)
    assert defect.title == "My own title"
    assert defect.area == "Checkout"
    assert defect.origin == Origin.AI and defect.review_state == ReviewState.DRAFT


def test_imported_report_merge_fills_only_empty_fields_and_refuses_verified_targets(lab):
    from uuid import uuid4

    from apps.core.services import ServiceError

    with lab.scope():
        draft = status.create_defect(
            lab.project,
            lab.tester,
            title="Reported checkout problem",
            steps="Imported steps",
            expected="Expected from report",
            actual="Actual from report",
            severity="",
            origin=Origin.AI,
            review_state=ReviewState.DRAFT,
        )
        draft.triage = {"source_document_id": str(uuid4())}
        draft.save(update_fields=["triage"])
        target = lab.defect("Existing checkout problem")
        target.steps = "Existing steps"
        target.save(update_fields=["steps"])

        merged = reporting.merge_imported_defect(draft, target, lab.tester)

        assert merged.title == "Existing checkout problem"
        assert merged.steps == "Existing steps"
        assert merged.expected == "Expected from report"
        assert merged.actual == "Actual from report"
        draft.refresh_from_db()
        assert draft.review_state == DefectReviewState.MERGED
        assert draft.merged_into_id == target.pk

        target.qa_status = QaStatus.VERIFIED
        target.save(update_fields=["qa_status"])
        closed_draft = status.create_defect(
            lab.project,
            lab.tester,
            title="The same issue in an imported report",
            severity="",
            origin=Origin.AI,
            review_state=ReviewState.DRAFT,
        )
        closed_draft.triage = {"source_document_id": str(uuid4())}
        closed_draft.save(update_fields=["triage"])
        with pytest.raises(ServiceError, match="closed or verified"):
            reporting.merge_imported_defect(closed_draft, target, lab.tester)
