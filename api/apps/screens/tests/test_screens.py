"""Screens: a screenshot set is read by the AI into test ideas and user flows, a person accepts
ideas, and ideas or a flow become cases (FR-SHOT-01 to 04; AI F3)."""

import io

import pytest
from PIL import Image
from tests.lab import Lab
from tests.support import stored_file

from apps.ai.models import AiDroppedItem
from apps.ai.providers import ProviderUnavailable
from apps.ai.tests.fakes import SCRIPTED, Scripted
from apps.files.models import FileState
from apps.plans.models import CaseRevision
from apps.screens import jobs
from apps.screens.models import IdeaState, Screen, ScreenIdea, UserFlow
from apps.sources.models import SourceDocument, SourceState

pytestmark = pytest.mark.django_db
URL = "/api/projects/lab/screens/"


@pytest.fixture
def lab(settings, django_capture_on_commit_callbacks):
    settings.AI_PROVIDER = SCRIPTED
    Scripted.script()
    lab = Lab()
    lab.commits = django_capture_on_commit_callbacks
    return lab


def png(width=390, height=844, colour=(240, 240, 240)) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (width, height), colour).save(out, "PNG")
    return out.getvalue()


def shots(lab, *names, state=FileState.AVAILABLE):
    files = []
    with lab.scope():
        for i, name in enumerate(names):
            stored = stored_file(
                lab.org, lab.project, name, png(colour=(i, i, i)), kind="screenshot"
            )
            if state != FileState.AVAILABLE:
                type(stored).all_objects.filter(pk=stored.pk).update(state=state)
                stored.refresh_from_db()
            files.append(stored)
    return files


def upload(lab, files, user=None, title="Checkout screens"):
    with lab.commits(execute=True):
        return lab.call(
            user or lab.tester,
            "post",
            URL,
            {"title": title, "file_ids": [str(f.pk) for f in files]},
        )


def detail(lab, set_id, user=None):
    return lab.call(user or lab.viewer, "get", f"{URL}{set_id}/").json()


def test_a_tester_uploads_screens_and_gets_ideas_and_a_flow(lab):
    files = shots(lab, "basket.png", "delivery-address.png", "pay_by_card.png")
    response = upload(lab, files)
    assert response.status_code == 200, response.content
    body = detail(lab, response.json()["id"])
    assert body["state"] == "ready"
    assert [s["label"] for s in body["screen_list"]] == ["S1", "S2", "S3"]
    assert [s["name"] for s in body["screen_list"]] == ["basket", "delivery address", "pay by card"]
    assert (body["screen_list"][0]["width"], body["screen_list"][0]["height"]) == (390, 844)
    assert all(len(s["ideas"]) == 2 for s in body["screen_list"])
    assert body["screen_list"][0]["image_url"]
    assert [step["label"] for step in body["flow_list"][0]["steps"]] == ["S1", "S2", "S3"]
    assert body["job"]["progress"] == "6 ideas and 1 flow."
    assert "test data" in body["notice"]


def test_the_model_is_sent_each_image_after_its_label(lab):
    files = shots(lab, "a.png", "b.png")
    upload(lab, files)
    first = Scripted.requests[0]
    assert first.feature == "draft_screen_ideas"
    assert [m.label for m in first.images] == ["S1", "S2"]
    assert all(m.mime == "image/png" and m.data.startswith(b"\x89PNG") for m in first.images)
    assert "[S1] a" in first.document
    flows = Scripted.requests[1]
    assert flows.feature == "draft_flows" and flows.images == ()


def test_screens_are_read_six_at_a_time(lab):
    files = shots(lab, *[f"s{i}.png" for i in range(8)])
    upload(lab, files)
    batches = [r for r in Scripted.requests if r.feature == "draft_screen_ideas"]
    assert [len(r.images) for r in batches] == [6, 2]


def test_ideas_about_unknown_screens_or_outside_the_image_are_dropped(lab):
    files = shots(lab, "a.png", "b.png")
    good = {
        "title": "Empty basket shows a prompt",
        "kind": "empty",
        "steps": ["Open the basket with nothing in it"],
        "expected": "The basket says it is empty and links to the shop.",
        "region": {"x": 0.1, "y": 0.2, "width": 0.5, "height": 0.1},
        "assumption": False,
    }
    Scripted.script(
        {
            "screens": [
                {
                    "screen": "S1",
                    "purpose": "Shows the basket.",
                    "ideas": [
                        good,
                        {
                            **good,
                            "title": "Off the edge",
                            "region": {"x": 0.8, "y": 0, "width": 0.5, "height": 0.1},
                        },
                        {**good, "title": "No steps", "steps": []},
                    ],
                },
                {"screen": "S9", "purpose": "Invented.", "ideas": [good]},
            ],
            "gaps": [],
        },
        {
            "flows": [
                {
                    "name": "Buy",
                    "steps": [{"screen": "S1", "action": "Pay"}, {"screen": "S7", "action": "x"}],
                }
            ],
            "gaps": [],
        },
    )
    body = detail(lab, upload(lab, files).json()["id"])
    s1 = body["screen_list"][0]
    assert s1["purpose"] == "Shows the basket."
    assert [i["title"] for i in s1["ideas"]] == ["Empty basket shows a prompt"]
    assert s1["ideas"][0]["region"] == {"x": 0.1, "y": 0.2, "width": 0.5, "height": 0.1}
    assert body["flow_list"] == []
    with lab.scope():
        reasons = sorted(AiDroppedItem.objects.values_list("reason", flat=True))
    assert reasons == ["empty_step", "outside_image", "unknown_screen", "unknown_screen"]


def test_accepted_ideas_become_cases_that_cite_their_screen(lab):
    files = shots(lab, "basket.png", "pay.png")
    set_id = upload(lab, files).json()["id"]
    plan, _, _ = lab.plan(title="Checkout", approve=False)
    ideas = detail(lab, set_id)["screen_list"][0]["ideas"]
    for idea in ideas:
        lab.call(lab.tester, "post", f"{URL}{set_id}/ideas/{idea['id']}/", {"decision": "accepted"})
    lab.call(
        lab.tester,
        "post",
        f"{URL}{set_id}/ideas/{ideas[1]['id']}/",
        {"decision": "rejected", "reason": "Covered elsewhere"},
    )
    response = lab.call(
        lab.tester,
        "post",
        f"{URL}{set_id}/to-plan/",
        {"plan": str(plan.display_no), "idea_ids": [i["id"] for i in ideas]},
    )
    assert response.status_code == 200, response.content
    assert len(response.json()["cases"]) == 1  # the rejected idea is not used
    with lab.scope():
        revision = CaseRevision.objects.get()
        used = ScreenIdea.objects.get(pk=ideas[0]["id"])
        screen = Screen.objects.get(position=1)
    assert revision.source_locator["screen"] == str(screen.pk)
    assert revision.origin == "ai"
    assert (used.state, used.case_revision_id) == (IdeaState.USED, revision.pk)
    again = lab.call(
        lab.tester, "post", f"{URL}{set_id}/ideas/{ideas[0]['id']}/", {"decision": "rejected"}
    )
    assert again.status_code == 400


def test_a_flow_becomes_one_draft_case_for_review(lab):
    files = shots(lab, "basket.png", "address.png", "pay.png")
    set_id = upload(lab, files).json()["id"]
    plan, _, _ = lab.plan(title="Checkout", approve=False)
    flow = detail(lab, set_id)["flow_list"][0]
    response = lab.call(
        lab.tester,
        "post",
        f"{URL}{set_id}/to-plan/",
        {"plan": str(plan.display_no), "flow_id": flow["id"]},
    )
    assert response.status_code == 200, response.content
    with lab.scope():
        revision = CaseRevision.objects.get()
    assert revision.review_state == "draft"
    assert revision.steps[0].startswith("On basket:")
    assert "pay" in revision.expected


def test_a_set_waits_for_its_scans_and_fails_if_one_is_refused(lab):
    files = shots(lab, "a.png", "b.png", state=FileState.SCANNING)
    set_id = upload(lab, files).json()["id"]
    assert detail(lab, set_id)["state"] == "waiting"
    with lab.scope(), lab.commits(execute=True):
        for stored in files:
            type(stored).all_objects.filter(pk=stored.pk).update(state=FileState.AVAILABLE)
            stored.refresh_from_db()
            jobs.file_became_available(stored)
    assert detail(lab, set_id)["state"] == "ready"

    refused = shots(lab, "c.png", "d.png", state=FileState.SCANNING)
    other = upload(lab, refused).json()["id"]
    with lab.scope():
        type(refused[0]).all_objects.filter(pk=refused[0].pk).update(state=FileState.REJECTED)
        jobs.file_became_available(refused[1])
        document = SourceDocument.objects.get(pk=other)
        document.refresh_from_db()
        from apps.screens.services import files_changed

        files_changed(document)
        document.refresh_from_db()
    assert document.state == SourceState.FAILED


def test_when_the_ai_cannot_be_reached_the_screens_are_kept(lab):
    Scripted.script(*[ProviderUnavailable] * 20)
    files = shots(lab, "a.png", "b.png")
    body = detail(lab, upload(lab, files).json()["id"])
    assert body["state"] == "ready"
    assert len(body["screen_list"]) == 2
    assert "could not read the screens" in body["job"]["error"]


def test_only_testers_add_sets_and_a_file_must_be_a_screenshot_of_this_project(lab):
    files = shots(lab, "a.png")
    assert upload(lab, files, user=lab.viewer).status_code == 403
    assert upload(lab, files, user=lab.developer).status_code == 403
    evidence = lab.file("evidence.png")
    assert upload(lab, [evidence]).status_code == 400
    assert upload(lab, files).status_code == 200
    assert upload(lab, files).status_code == 400  # already in a set


def test_screenshot_sets_are_not_listed_as_prd_sources(lab):
    upload(lab, shots(lab, "a.png"))
    assert lab.call(lab.viewer, "get", "/api/projects/lab/sources/").json() == []
    assert len(lab.call(lab.viewer, "get", URL).json()) == 1
    with lab.scope():
        assert UserFlow.objects.count() == 0  # one screen has no flow
