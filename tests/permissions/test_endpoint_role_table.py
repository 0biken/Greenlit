"""Every API endpoint × every role (M1-11, SEC §4).

The build fails if an endpoint has no declared policy, so a new endpoint cannot ship with
DRF's silent default. Endpoints with a role-gated method other than GET need a body sample in
SAMPLES, and routes with URL parameters need an entry in PARAMS, so they are exercised too.
"""

import hashlib
import itertools
import uuid
from datetime import timedelta

import pytest
from django.db import connection
from django.test import Client
from django.utils import timezone

from apps.ai.models import AiDraft
from apps.changes.models import ChangeRequest, ChangeState, ChangeTask, TaskKind
from apps.core.models import (
    CounterKind,
    Invitation,
    Job,
    JobState,
    Membership,
    MembershipStatus,
    Organisation,
    Project,
    ProjectMember,
    Role,
    User,
)
from apps.core.numbering import next_number
from apps.core.policy import can
from apps.core.tenancy import org_scope
from apps.defects.reporting import report_bug
from apps.defects.status import create_defect, set_tracker_status
from apps.plans import services as plans
from apps.reports.services import sign_off
from apps.reports.sharing import create_link
from apps.requirements.services import create_requirement
from apps.runs.models import CaseResult
from apps.runs.services import create_release, start_run
from apps.sources import parsing as source_parsing
from apps.sources import services as sources
from tests.support import (
    HANDLED,
    api_endpoints,
    declared,
    methods_of,
    picture_form,
    stored_file,
    url_for,
)

pytestmark = pytest.mark.django_db

ROLES = [r.value for r in Role]
_counter = itertools.count(1)


@pytest.fixture(autouse=True)
def enable_all_feature_flags(settings):
    """Exercise authorization independently of per-deployment module rollout flags."""
    settings.FEATURE_FLAGS = ["all"]


def _letters(n: int) -> str:
    out = ""
    for _ in range(3):
        out, n = out + chr(ord("A") + n % 26), n // 26
    return out


# Request bodies for role-gated methods other than GET. Each is called with the fixture's
# context and must produce fresh values, because every role makes the call in turn.
SAMPLES = {
    ("api/invites/", "post"): lambda ctx: {
        "email": f"invitee{next(_counter)}@example.com",
        "role": "viewer",
    },
    ("api/projects/", "post"): lambda ctx: {"name": "Sample", "key": _letters(next(_counter))},
    ("api/jobs/<uuid:job_id>/rerun/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/files/", "post"): lambda ctx: {
        "kind": "evidence",
        "name": "shot.png",
        "size": 100,
    },
    ("api/files/<uuid:file_id>/complete/", "post"): lambda ctx: {},
    ("api/members/<uuid:user_id>/", "patch"): lambda ctx: {"role": "developer"},
    ("api/members/<uuid:user_id>/", "delete"): lambda ctx: {},
    ("api/invites/<uuid:invite_id>/", "delete"): lambda ctx: {},
    ("api/projects/<str:key>/", "patch"): lambda ctx: {"client_name": "Client X"},
    ("api/projects/<str:key>/", "delete"): lambda ctx: {},
    ("api/projects/<str:key>/defects/<str:defect_id>/", "delete"): lambda ctx: {},
    ("api/projects/<str:key>/members/", "post"): lambda ctx: {"user_id": ctx["fresh_member"]()},
    ("api/projects/<str:key>/members/<uuid:user_id>/", "delete"): lambda ctx: {},
    ("api/inbox/<str:item_id>/snooze/", "post"): lambda ctx: {
        "reason": "Waiting for staging",
        "until": (timezone.now() + timedelta(days=2)).isoformat(),
    },
    ("api/inbox/<str:item_id>/unsnooze/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/releases/<str:version>/sign-off/", "post"): lambda ctx: {"reason": ""},
    ("api/projects/<str:key>/defects/<str:defect_id>/fixed/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/defects/", "post"): lambda ctx: {"title": "Sample defect"},
    ("api/projects/<str:key>/releases/", "post"): lambda ctx: {"version": f"8.{next(_counter)}"},
    ("api/projects/<str:key>/releases/<str:version>/cancel/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/releases/<str:version>/report/draft/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/screens/", "post"): lambda ctx: {
        "file_ids": ctx["fresh_screenshots"]()
    },
    ("api/projects/<str:key>/screens/<uuid:set_id>/read/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/screens/<uuid:set_id>/to-plan/", "post"): lambda ctx: {
        "plan": ctx["fresh_plan"](),
        "flow_id": ctx["flow_id"],
    },
    ("api/projects/<str:key>/screens/<uuid:set_id>/screens/<uuid:screen_id>/", "patch"): (
        lambda ctx: {"name": "Basket"}
    ),
    ("api/projects/<str:key>/screens/<uuid:set_id>/ideas/<uuid:idea_id>/", "post"): (
        lambda ctx: {"decision": "accepted"}
    ),
    ("api/projects/<str:key>/releases/<str:version>/report/", "patch"): lambda ctx: {
        "summary": "Not ready yet.",
        "sections": [],
    },
    ("api/projects/<str:key>/releases/<str:version>/report/", "delete"): lambda ctx: {},
    ("api/projects/<str:key>/runs/", "post"): lambda ctx: {
        "plan": ctx["plan_no"],
        "release": ctx["open_release"],
    },
    ("api/projects/<str:key>/runs/<str:run_id>/complete/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/releases/<str:version>/share-links/", "post"): lambda ctx: {},
    (
        "api/projects/<str:key>/releases/<str:version>/share-links/<uuid:link_id>/",
        "delete",
    ): lambda ctx: {},
    ("api/projects/<str:key>/runs/<str:run_id>/results/<uuid:result_id>/", "put"): lambda ctx: {
        "outcome": "passed"
    },
    (
        "api/projects/<str:key>/runs/<str:run_id>/results/<uuid:result_id>/evidence/",
        "post",
    ): lambda ctx: {"file_ids": [ctx["file_id"]]},
    ("api/org/export/", "post"): lambda ctx: {},
    ("api/org/logo/", "put"): lambda ctx: picture_form(),
    ("api/org/logo/", "delete"): lambda ctx: {},
    ("api/org/my-photo/", "put"): lambda ctx: picture_form(),
    ("api/org/my-photo/", "delete"): lambda ctx: {},
    ("api/trash/restore/", "post"): lambda ctx: {
        "kind": "defect",
        "id": ctx["fresh_deleted_defect"](),
    },
    ("api/projects/<str:key>/defects/<str:defect_id>/", "patch"): lambda ctx: {"title": "Renamed"},
    ("api/projects/<str:key>/defects/<str:defect_id>/assign/", "post"): lambda ctx: {
        "assignee_id": None
    },
    ("api/projects/<str:key>/defects/report/", "post"): lambda ctx: {
        "note": "The page goes blank after paying",
        "evidence_file_ids": [ctx["fresh_evidence"]()],
    },
    ("api/projects/<str:key>/defects/<str:defect_id>/triage/", "post"): lambda ctx: {
        "severity": "high"
    },
    ("api/projects/<str:key>/defects/<str:defect_id>/dismiss/", "post"): lambda ctx: {
        "reason": "Not a bug"
    },
    ("api/projects/<str:key>/defects/<str:defect_id>/write-up/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/defects/<str:defect_id>/merge/", "post"): lambda ctx: ctx[
        "fresh_merge_case"
    ](),
    ("api/projects/<str:key>/sources/<uuid:source_id>/import-report/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/releases/<str:version>/", "patch"): lambda ctx: {
        "due": (timezone.localdate() + timedelta(days=next(_counter))).isoformat()
    },
    ("api/projects/<str:key>/defects/<str:defect_id>/status/", "post"): lambda ctx: {
        "status": "closed"
    },
    ("api/projects/<str:key>/defects/<str:defect_id>/decision/", "post"): lambda ctx: {
        "decision": "deferred",
        "reason": "Moved to the next release",
    },
    ("api/projects/<str:key>/requirements/", "post"): lambda ctx: {
        "title": "Sample requirement",
        "text": "Something must be true.",
    },
    ("api/projects/<str:key>/requirements/<str:requirement_id>/", "patch"): lambda ctx: {
        "text": f"Changed {next(_counter)} times."
    },
    ("api/projects/<str:key>/requirements/<str:requirement_id>/review/", "post"): lambda ctx: {
        "decision": "accepted"
    },
    ("api/projects/<str:key>/sources/", "post"): lambda ctx: {
        "title": "Checkout screenshots",
        "test_data_confirmed": True,
        "screens": [{"file_id": ctx["fresh_screenshot"](), "title": "Checkout"}],
    },
    ("api/projects/<str:key>/sources/<uuid:source_id>/draft/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/sources/<uuid:source_id>/accept/", "post"): lambda ctx: {
        "numbers": [ctx["fresh_draft"]()]
    },
    ("api/projects/<str:key>/plans/", "post"): lambda ctx: {"title": "Another plan"},
    ("api/projects/<str:key>/plans/<str:plan_id>/case-drafts/", "post"): lambda ctx: {
        "requirements": [ctx["requirement_no"]]
    },
    ("api/projects/<str:key>/plans/<str:plan_id>/case-drafts/accept/", "post"): lambda ctx: {
        "numbers": [int(ctx["fresh_case_draft"]())]
    },
    (
        "api/projects/<str:key>/plans/<str:plan_id>/case-drafts/<str:case_id>/",
        "patch",
    ): lambda ctx: {"title": "Renamed draft"},
    (
        "api/projects/<str:key>/plans/<str:plan_id>/case-drafts/<str:case_id>/review/",
        "post",
    ): lambda ctx: {"decision": "accepted"},
    ("api/projects/<str:key>/plans/<str:plan_id>/draft/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/plans/<str:plan_id>/draft/", "delete"): lambda ctx: {},
    ("api/projects/<str:key>/plans/<str:plan_id>/draft/cases/", "post"): lambda ctx: {
        "title": "Another case",
        "steps": ["Do it"],
        "expected": "It works.",
    },
    (
        "api/projects/<str:key>/plans/<str:plan_id>/draft/cases/<str:case_id>/",
        "patch",
    ): lambda ctx: {"title": "Renamed case"},
    (
        "api/projects/<str:key>/plans/<str:plan_id>/draft/cases/<str:case_id>/",
        "delete",
    ): lambda ctx: {},
    ("api/projects/<str:key>/plans/<str:plan_id>/draft/submit/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/plans/<str:plan_id>/draft/approve/", "post"): lambda ctx: {},
    (
        "api/projects/<str:key>/plans/<str:plan_id>/versions/<str:version>/roll-back/",
        "post",
    ): lambda ctx: {},
    ("api/projects/<str:key>/defects/<str:defect_id>/retests/", "post"): lambda ctx: {
        "outcome": "passed",
        "evidence_file_ids": [ctx["file_id"]],
    },
    ("api/projects/<str:key>/changes/", "post"): lambda ctx: {
        "title": "Sample change",
        "description": "Update the checkout flow.",
    },
    ("api/projects/<str:key>/changes/<uuid:change_id>/", "patch"): lambda ctx: {
        "title": "Updated sample change",
    },
    ("api/projects/<str:key>/changes/<uuid:change_id>/replan/", "post"): lambda ctx: {},
    ("api/projects/<str:key>/changes/<uuid:change_id>/tasks/", "post"): lambda ctx: {
        "kind": "dev_task",
        "title": "Update checkout flow",
    },
    (
        "api/projects/<str:key>/changes/<uuid:change_id>/tasks/<uuid:task_id>/review/",
        "patch",
    ): lambda ctx: {"decision": "accepted"},
    (
        "api/projects/<str:key>/changes/<uuid:change_id>/tasks/<uuid:task_id>/assign/",
        "post",
    ): lambda ctx: {"assignee_id": None},
    (
        "api/projects/<str:key>/changes/<uuid:change_id>/tasks/<uuid:task_id>/done/",
        "post",
    ): lambda ctx: {"done": True},
    ("api/projects/<str:key>/changes/<uuid:change_id>/decision/", "post"): lambda ctx: {
        "approve": True,
    },
}


def role_gated_calls():
    """(route, view class, method, action) for every role-gated method of every endpoint."""
    for route, view_cls in api_endpoints():
        actions = declared(view_cls) if view_cls else None
        if not isinstance(actions, dict):
            continue
        for method in HANDLED:
            if hasattr(view_cls, method):
                action = actions.get(method.upper())
                if action is not None:
                    yield route, view_cls, method, action


def body_for(route: str, method: str, ctx: dict):
    if method == "get":
        return None
    sample = SAMPLES.get((route, method))
    assert sample is not None, (
        f"{method.upper()} {route} is role-gated; add a body sample to SAMPLES in this table"
    )
    return sample(ctx)


def call(client: Client, route: str, method: str, org_slug: str | None, ctx: dict):
    kwargs = {"headers": {"X-Org": org_slug}} if org_slug else {}
    body = body_for(route, method, ctx)
    # A parameter given as a function makes a fresh target for each call.
    params = {**ctx["params"], **ctx.get("route_params", {}).get(route, {})}
    # A call that uses up its target gets a fresh one, without changing the route's other methods.
    params.update(ctx.get("method_params", {}).get((route, method), {}))
    params = {k: v() if callable(v) else v for k, v in params.items()}
    if isinstance(body, tuple):  # a form with a file, already encoded
        kwargs.update(data=body[0], content_type=body[1])
    elif body is not None:
        kwargs.update(data=body, content_type="application/json")
    return getattr(client, method)(url_for(route, params), **kwargs)


def _org_with_a_member_of_each_role():
    org_id = uuid.uuid4()
    users = {}
    with org_scope(org_id):
        org = Organisation.objects.create(id=org_id, name="Table", slug="table")
        project = Project.objects.create(org_id=org.id, name="Sample", key="SAMPLE")
        for role in ROLES:
            user = User.objects.create_user(f"{role}@table.example", "x" * 14)
            Membership.objects.create(
                org_id=org.id, user=user, role=role, status=MembershipStatus.ACTIVE
            )
            # Everyone is on the sample project, so the matrix answer is not hidden by 404s.
            ProjectMember.objects.create(org_id=org.id, project=project, user=user)
            users[role] = user
        # A job that gave up, so re-running it is a valid request.
        job = Job.objects.create(org_id=org.id, kind="sample", state=JobState.DEAD)
        # An available file, so downloading it and completing it (a no-op) are valid requests.
        upload = stored_file(org, project, "evidence.png")
        requirement = create_requirement(project, None, title="Pay by card", text="Card payments.")
        # A published plan, an open release and a run on it, so the run routes have targets.
        plan = plans.create_plan(project, None, title="Sample plan")
        plans.add_case(
            plans.draft_of(plan), None, title="Pays by card", steps=["Pay"], expected="Paid."
        )
        version = plans.approve(plans.draft_of(plan), None)
        open_release = create_release(project, None, name="7.0")
        run = start_run(open_release, version, None)
        result = CaseResult.objects.get(run=run)
        # A signed-off release, so its PDF and share links are valid requests.
        signed = create_release(project, None, name="6.0")
        sign_off(signed, Membership.objects.get(user=users[Role.OWNER.value]), None)
        fixer = User.objects.create_user("fixer@table.example", "x" * 14)
        Membership.objects.create(
            org_id=org.id, user=fixer, role=Role.DEVELOPER, status=MembershipStatus.ACTIVE
        )

    def fresh_release() -> str:
        """An empty open release, so signing it off is a valid request (it is Ready)."""
        with org_scope(org.id):
            return create_release(project, None, name=f"9.{next(_counter)}").name

    def fresh_fixed_defect() -> str:
        """A defect someone else marked fixed: setting it fixed again is a no-op, and any
        tester may retest it (the fixer-cannot-verify rule does not apply to them)."""
        with org_scope(org.id):
            defect = create_defect(project, None, title="Sample defect")
            set_tracker_status(defect, fixer, "fixed")
        return str(defect.display_no)

    def fresh_evidence() -> str:
        with org_scope(org.id):
            return str(stored_file(org, project, "error.png").pk)

    merge_case = {}

    def fresh_qa_report() -> str:
        """A parsed legacy QA report, ready for an authorized import request."""
        with org_scope(org.id):
            stored = stored_file(org, project, "legacy-report.pdf", kind="qa_report")
            document = sources.create_qa_report(
                project, users[Role.QA_ENGINEER.value], file_id=stored.pk
            )
            sources.store_extraction(
                document, source_parsing.parse_text("Checkout fails after payment.")
            )
        return str(document.pk)

    def fresh_merge_case() -> dict:
        """An imported draft and open target for the reviewed merge endpoint."""
        with org_scope(org.id):
            draft = create_defect(
                project,
                users[Role.QA_ENGINEER.value],
                title="Imported checkout defect",
                severity="",
                origin="ai",
                review_state="draft",
            )
            draft.triage = {"source_document_id": str(uuid.uuid4()), "source_title": "Legacy QA"}
            draft.save(update_fields=["triage", "updated_at"])
            target = create_defect(project, None, title="Existing checkout defect")
        merge_case["draft_id"] = str(draft.display_no)
        return {"target": str(target.display_no)}

    def fresh_reported_defect() -> str:
        """A bug reported from evidence, waiting for triage: each call triages its own."""
        with org_scope(org.id):
            defect = report_bug(
                project,
                users[Role.QA_ENGINEER.value],
                note="The page goes blank after paying",
                evidence_file_ids=[stored_file(org, project, "error.png").pk],
            )
        return str(defect.display_no)

    def fresh_deleted_defect() -> str:
        with org_scope(org.id):
            d = create_defect(project, users[Role.OWNER.value], title="Deleted for restore test")
            d.delete()
        return str(d.pk)

    def fresh_member() -> str:
        """A viewer on the sample project, for calls that change or remove someone."""
        with org_scope(org.id):
            user = User.objects.create_user(f"target{next(_counter)}@table.example", "x" * 14)
            Membership.objects.create(
                org_id=org.id, user=user, role=Role.VIEWER, status=MembershipStatus.ACTIVE
            )
            ProjectMember.objects.create(org_id=org.id, project=project, user=user)
        return str(user.id)

    def fresh_screenshot() -> str:
        with org_scope(org.id):
            screenshot = stored_file(org, project, f"screen{next(_counter)}.png")
            screenshot.kind = "screenshot"
            screenshot.save(update_fields=["kind", "updated_at"])
            return str(screenshot.pk)

    def fresh_invitation() -> str:
        with org_scope(org.id):
            invitation = Invitation.objects.create(
                org_id=org.id,
                email=f"pending{next(_counter)}@table.example",
                role=Role.VIEWER,
                token_hash=hashlib.sha256(uuid.uuid4().bytes).hexdigest(),
                expires_at=timezone.now() + timedelta(days=1),
                invited_by=users[Role.OWNER.value],
            )
        return str(invitation.id)

    change_target: dict = {}

    def fresh_change() -> str:
        with org_scope(org.id):
            change = ChangeRequest.objects.create(
                org_id=org.id,
                project=project,
                display_no=next_number(project.pk, org.pk, CounterKind.CHANGE_REQUEST),
                title="Sample change",
                description="Update the checkout flow.",
                raised_by=users[Role.OWNER.value],
            )
            ChangeTask.objects.create(
                org_id=org.id,
                change_request=change,
                position=1,
                kind=TaskKind.DEV_TASK,
                title="Update checkout flow",
            )
            change_target["change"] = change
        return str(change.pk)

    def fresh_task() -> str:
        with org_scope(org.id):
            change = change_target["change"]
            position = change.tasks.count() + 1
            return str(
                ChangeTask.objects.create(
                    org_id=org.id,
                    change_request=change,
                    position=position,
                    kind=TaskKind.DEV_TASK,
                    title="Update checkout flow",
                    review_state=("accepted" if change.state == ChangeState.APPROVED else "draft"),
                ).pk
            )

    def fresh_workable_change() -> str:
        change_id = fresh_change()
        with org_scope(org.id):
            change_target["change"].state = ChangeState.APPROVED
            change_target["change"].save(update_fields=["state"])
            change_target["change"].tasks.update(review_state="accepted")
        return change_id

    last_case: dict = {"no": "1"}

    def fresh_plan(drafted: bool = True) -> str:
        """A plan at version 1.0 with one case and, by default, an open draft of it, so each
        call that changes a draft has its own to change."""
        with org_scope(org.id):
            made = plans.create_plan(project, None, title=f"Plan {next(_counter)}")
            revision = plans.add_case(
                plans.draft_of(made), None, title="A case", steps=["Do it"], expected="Works."
            )
            plans.approve(plans.draft_of(made), None)
            if drafted:
                plans.open_draft(made, None)
            last_case["no"] = str(revision.test_case.display_no)
        return str(made.display_no)

    # A plan with two versions and no draft: rolling back to 1.0 is valid any number of times.
    rolled = fresh_plan()
    with org_scope(org.id):
        twice = plans.TestPlan.objects.get(project=project, display_no=int(rolled))
        case = plans.TestCase.objects.get(project=project, display_no=int(last_case["no"]))
        plans.edit_case(plans.draft_of(twice), case, None, title="A changed case")
        plans.approve(plans.draft_of(twice), None)
    plan_base = "api/projects/<str:key>/plans/<str:plan_id>/"

    with org_scope(org.id):
        source = sources.create_from_text(
            project, None, title="Sample PRD", text="A cashier must check every item twice."
        )

    def fresh_draft() -> int:
        """A requirement drafted from the sample source, waiting for review."""
        with org_scope(org.id):
            made = create_requirement(
                project,
                None,
                title="A draft",
                text="Drafted.",
                review_state="draft",
                origin="ai",
                source_document=source,
            )
        return made.display_no

    # A screenshot set with two screens, ideas to decide and a flow to turn into a case.
    from apps.screens import services as screen_services
    from apps.screens.models import Screen, ScreenIdea, UserFlow

    def fresh_screenshots() -> list[str]:
        with org_scope(org.id):
            return [str(stored_file(org, project, "shot.png", kind="screenshot").pk)]

    with org_scope(org.id):
        shot_set = screen_services.create_set(
            project,
            None,
            title="Sample screens",
            file_ids=[*fresh_screenshots(), *fresh_screenshots()],
        )
        first, second = Screen.objects.filter(source=shot_set)
        flow = UserFlow.objects.create(
            org_id=org.id,
            source=shot_set,
            name="Buy",
            steps=[
                {"screen_id": str(first.pk), "action": "Add to basket"},
                {"screen_id": str(second.pk), "action": "Pay"},
            ],
        )

    def fresh_idea() -> str:
        with org_scope(org.id):
            return str(
                ScreenIdea.objects.create(
                    org_id=org.id,
                    screen=first,
                    title="An idea",
                    kind="happy",
                    steps=["Open it"],
                    expected="It opens.",
                ).pk
            )

    screens_base = "api/projects/<str:key>/screens/<uuid:set_id>/"
    shot_params = {"set_id": str(shot_set.pk)}

    # One plan whose AI-drafted cases are reviewed: each call gets its own draft to decide.
    drafted_for = fresh_plan(drafted=False)

    def fresh_case_draft() -> str:
        """A case the AI drafted for that plan, waiting for review."""
        with org_scope(org.id):
            target = plans.TestPlan.objects.get(project=project, display_no=int(drafted_for))
            revision = plans._new_case(
                target,
                None,
                {
                    "title": "A drafted case",
                    "preconditions": "",
                    "steps": ["Do it"],
                    "expected": "Works.",
                    "priority": "medium",
                },
                [requirement],
                "draft",
                "ai",
                "positive",
            )
            AiDraft.objects.create(
                org_id=org.id,
                target_type="case_revision",
                target_id=revision.pk,
                flags={"plan": str(target.pk)},
            )
        return str(revision.test_case.display_no)

    case_drafts = plan_base + "case-drafts/"

    def fresh_link() -> str:
        with org_scope(org.id):
            return str(create_link(signed, None)[0].pk)

    def fresh_project() -> str:
        """A project everyone is on, so a role that may not delete it gets 403, not 404."""
        with org_scope(org.id):
            made = Project.objects.create(
                org_id=org.id, name="Spare", key="Z" + _letters(next(_counter))
            )
            for user in users.values():
                ProjectMember.objects.create(org_id=org.id, project=made, user=user)
        return made.key

    signed_release = {"version": "6.0", "link_id": fresh_link}
    ctx = {
        "method_params": {("api/projects/<str:key>/", "delete"): {"key": fresh_project}},
        "route_params": {
            "api/projects/<str:key>/changes/<uuid:change_id>/": {"change_id": fresh_change},
            "api/projects/<str:key>/changes/<uuid:change_id>/replan/": {"change_id": fresh_change},
            "api/projects/<str:key>/changes/<uuid:change_id>/tasks/": {"change_id": fresh_change},
            "api/projects/<str:key>/changes/<uuid:change_id>/tasks/<uuid:task_id>/review/": {
                "change_id": fresh_change,
                "task_id": fresh_task,
            },
            "api/projects/<str:key>/changes/<uuid:change_id>/tasks/<uuid:task_id>/assign/": {
                "change_id": fresh_change,
                "task_id": fresh_task,
            },
            "api/projects/<str:key>/changes/<uuid:change_id>/tasks/<uuid:task_id>/done/": {
                "change_id": fresh_workable_change,
                "task_id": fresh_task,
            },
            "api/projects/<str:key>/changes/<uuid:change_id>/decision/": {
                "change_id": fresh_change,
            },
            case_drafts + "accept/": {"plan_id": drafted_for},
            case_drafts + "<str:case_id>/": {"plan_id": drafted_for, "case_id": fresh_case_draft},
            case_drafts + "<str:case_id>/review/": {
                "plan_id": drafted_for,
                "case_id": fresh_case_draft,
            },
            "api/projects/<str:key>/requirements/<str:requirement_id>/review/": {
                "requirement_id": lambda: str(fresh_draft())
            },
            plan_base + "versions/<str:version>/": {"version": "draft"},
            plan_base + "versions/<str:version>/roll-back/": {
                "plan_id": rolled,
                "version": "1.0",
            },
            "api/projects/<str:key>/defects/<str:defect_id>/triage/": {
                "defect_id": fresh_reported_defect
            },
            "api/projects/<str:key>/defects/<str:defect_id>/dismiss/": {
                "defect_id": fresh_reported_defect
            },
            "api/projects/<str:key>/defects/<str:defect_id>/write-up/": {
                "defect_id": fresh_reported_defect
            },
            "api/projects/<str:key>/defects/<str:defect_id>/merge/": {
                "defect_id": lambda: merge_case["draft_id"]
            },
            "api/projects/<str:key>/sources/<uuid:source_id>/import-report/": {
                "source_id": fresh_qa_report
            },
            screens_base: shot_params,
            screens_base + "read/": shot_params,
            screens_base + "to-plan/": shot_params,
            screens_base + "screens/<uuid:screen_id>/": {**shot_params, "screen_id": str(first.pk)},
            screens_base + "ideas/<uuid:idea_id>/": {**shot_params, "idea_id": fresh_idea},
            "api/projects/<str:key>/releases/<str:version>/report.pdf": signed_release,
            "api/projects/<str:key>/releases/<str:version>/share-links/": signed_release,
            "api/projects/<str:key>/releases/<str:version>/share-links/<uuid:link_id>/": (
                signed_release
            ),
        },
        "fresh_deleted_defect": fresh_deleted_defect,
        "fresh_member": fresh_member,
        "fresh_screenshot": fresh_screenshot,
        "fresh_merge_case": fresh_merge_case,
        "fresh_plan": fresh_plan,
        "fresh_screenshots": fresh_screenshots,
        "fresh_evidence": fresh_evidence,
        "flow_id": str(flow.pk),
        "fresh_draft": fresh_draft,
        "fresh_case_draft": fresh_case_draft,
        "fresh_change": fresh_change,
        "requirement_no": requirement.display_no,
        "file_id": str(upload.id),
        "plan_no": plan.display_no,
        "open_release": open_release.name,
        "params": {
            "run_id": str(run.display_no),
            "result_id": str(result.pk),
            "job_id": str(job.id),
            "file_id": str(upload.id),
            "user_id": fresh_member,
            "invite_id": fresh_invitation,
            "version": fresh_release,
            "defect_id": fresh_fixed_defect,
            "requirement_id": str(requirement.display_no),
            "source_id": str(source.pk),
            # `plan_id` is worked out before `case_id`, which names that plan's own case.
            "plan_id": fresh_plan,
            "case_id": lambda: last_case["no"],
            "item_id": f"requirement.{requirement.pk}",
        },
    }
    return org, users, ctx


def _as_app_role():
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def test_the_table_is_not_empty():
    assert len(list(api_endpoints())) >= 10
    assert len(list(role_gated_calls())) >= 5


@pytest.mark.parametrize("route,view_cls", list(api_endpoints()), ids=lambda v: str(v))
def test_every_endpoint_declares_a_policy(route, view_cls):
    assert view_cls is not None, f"{route}: not a DRF view; add a policy and a row to this table"
    assert declared(view_cls) is not None, (
        f"{route} declares no policy. Use requires(Action.X), AuthenticatedOnly or Public "
        "from apps.core.policy."
    )


@pytest.mark.parametrize("route,view_cls,method,action", list(role_gated_calls()), ids=str)
def test_each_role_gets_the_matrix_answer(route, view_cls, method, action):
    org, users, ctx = _org_with_a_member_of_each_role()
    _as_app_role()
    for role, user in users.items():
        client = Client()
        client.force_login(user)
        response = call(client, route, method, org.slug, ctx)
        if can(role, action):
            assert response.status_code < 400, (
                f"{method.upper()} {route} as {role}: {response.status_code} {response.content!r}"
            )
        else:
            assert response.status_code == 403, (
                f"{method.upper()} {route} as {role}: {response.status_code}"
            )


@pytest.mark.parametrize("route,view_cls,method,action", list(role_gated_calls()), ids=str)
def test_without_an_organisation_or_membership_it_is_not_found(route, view_cls, method, action):
    org, _, ctx = _org_with_a_member_of_each_role()
    outsider = User.objects.create_user("outsider@table.example", "x" * 14)
    _as_app_role()
    client = Client()
    client.force_login(outsider)
    assert call(client, route, method, None, ctx).status_code == 404
    assert call(client, route, method, org.slug, ctx).status_code == 404


@pytest.mark.parametrize("route,view_cls", list(api_endpoints()), ids=lambda v: str(v))
def test_anonymous_callers_only_reach_public_endpoints(route, view_cls):
    response = Client().get(url_for(route))
    if declared(view_cls) == "public":
        # A public form takes a POST and has nothing to read.
        assert response.status_code == (200 if "get" in methods_of(view_cls) else 405)
    elif declared(view_cls) == "token":
        # A share-link route asks for no sign-in; without a valid token there is nothing there.
        assert response.status_code == 404
    elif declared(view_cls) == "staff":
        # Staff routes answer 404 to non-staff callers so they stay invisible to tenants.
        assert response.status_code == 404
    else:
        assert response.status_code in (401, 403), f"{route} answered {response.status_code}"


@pytest.mark.parametrize(
    "route,view_cls",
    [(r, cls) for r, cls in api_endpoints() if cls is not None and declared(cls) == "staff"],
    ids=lambda v: str(v),
)
def test_non_staff_members_get_not_found_on_staff_endpoints(route, view_cls):
    org, users, _ = _org_with_a_member_of_each_role()
    _as_app_role()
    for role in ROLES:
        client = Client()
        client.force_login(users[role])
        for method in methods_of(view_cls):
            response = getattr(client, method)(url_for(route), headers={"X-Org": org.slug})
            assert response.status_code == 404, f"{method.upper()} {route} as {role}"
