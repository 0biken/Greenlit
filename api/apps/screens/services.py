"""Screenshot sets, the test ideas read from them, and turning ideas and flows into test cases
(FR-SHOT-01 to 04; AI F3).

    upload screenshots -> create_set -> (files pass their scan) -> read_screens job
      -> ideas per screen and flows across the set -> a person accepts ideas
      -> to_plan: accepted ideas, or a whole flow, become cases in a plan's draft
"""

import re
from pathlib import PurePath

from django.db import transaction

from apps.core import audit
from apps.core.choices import Origin, ReviewState
from apps.core.jobs import enqueue
from apps.core.models import CounterKind, Project
from apps.core.numbering import format_display_id
from apps.core.services import ServiceError
from apps.files.models import FileState, StoredFile
from apps.plans import services as plans
from apps.plans.models import TestPlan
from apps.screens.models import IdeaState, Screen, ScreenIdea, UserFlow
from apps.sources.models import SourceDocument, SourceKind, SourceState

MAX_SCREENS = 30
USABLE = (FileState.PENDING, FileState.SCANNING, FileState.AVAILABLE)
REFUSED = (FileState.REJECTED, FileState.INFECTED)
JOB = "read_screens"
TEST_DATA_NOTICE = (
    "Screenshots are sent to the AI provider. Use test data: no real customer names, card "
    "numbers or personal details."
)


def _name(stored: StoredFile) -> str:
    """ "02_delivery-address.png" -> "delivery address": the order number in a file name sets
    the screen's position, not its name."""
    stem = PurePath(stored.original_name).stem.replace("_", " ").replace("-", " ")
    return re.sub(r"^\s*\d{1,3}[\s.)]*", "", stem).strip()[:120]


def create_set(project: Project, actor, *, title: str, file_ids: list) -> SourceDocument:
    """A screenshot set from uploaded images, in the order given. Read once every image has
    passed its checks: now if they all have, otherwise when the last scan finishes."""
    ids = list(dict.fromkeys(str(i) for i in file_ids))
    if not ids:
        raise ServiceError("Add at least one screenshot.")
    if len(ids) > MAX_SCREENS:
        raise ServiceError(f"A set holds up to {MAX_SCREENS} screenshots. Split it into two.")
    files = {
        str(f.pk): f
        for f in StoredFile.objects.filter(pk__in=ids, project=project, kind="screenshot")
    }
    if len(files) != len(ids) or any(f.state not in USABLE for f in files.values()):
        raise ServiceError("Upload the screenshots again: one of them cannot be used.")
    if Screen.objects.filter(file_id__in=ids).exists():
        raise ServiceError("One of those screenshots is already in a set.", code="conflict")
    with transaction.atomic():
        document = SourceDocument.objects.create(
            org_id=project.org_id,
            project=project,
            kind=SourceKind.SCREENSHOT_SET,
            title=(title.strip() or f"{len(ids)} screens")[:200],
            page_count=len(ids),
            created_by=actor,
        )
        for position, file_id in enumerate(ids, start=1):
            Screen.objects.create(
                org_id=project.org_id,
                source=document,
                file=files[file_id],
                position=position,
                name=_name(files[file_id]) or f"Screen {position}",
                created_by=actor,
            )
        audit.record(
            "source.added", "source_document", document.pk, actor=actor, after={"screens": len(ids)}
        )
        if all(f.state == FileState.AVAILABLE for f in files.values()):
            start_reading(document, actor)
    return document


def start_reading(document: SourceDocument, actor=None) -> None:
    """Queue F3 for the set. Ideas already drafted are kept; a screen that has some is not
    sent again, so reading again only fills in what is missing."""
    if document.state == SourceState.PARSING and document.job_id:
        return
    job = enqueue(JOB, org_id=document.org_id, user=actor, source_id=str(document.pk))
    document.state, document.failure, document.job_id = SourceState.PARSING, "", job.pk
    document.save(update_fields=["state", "failure", "job_id", "updated_at"])


def files_changed(document: SourceDocument) -> None:
    """A screenshot's scan finished: read the set once all are ready, or fail it if one was
    refused."""
    if document.state != SourceState.WAITING:
        return
    states = list(document.screens.values_list("file__state", flat=True))
    if any(state in REFUSED for state in states):
        document.state = SourceState.FAILED
        document.failure = "A screenshot failed its checks. Upload the set again without it."
        document.save(update_fields=["state", "failure", "updated_at"])
    elif states and all(state == FileState.AVAILABLE for state in states):
        start_reading(document, document.created_by)


def rename_screen(screen: Screen, actor, name: str) -> Screen:
    name = name.strip()
    if not name or len(name) > 120:
        raise ServiceError("Give the screen a name of up to 120 characters.")
    before = screen.name
    screen.name = name
    screen.save(update_fields=["name", "updated_at"])
    audit.record(
        "screen.renamed",
        "screen",
        screen.pk,
        actor=actor,
        before={"name": before},
        after={"name": name},
    )
    return screen


def decide_idea(idea: ScreenIdea, actor, decision: str, reason: str = "") -> ScreenIdea:
    if idea.state == IdeaState.USED:
        raise ServiceError("This idea is already a test case.", code="conflict")
    if decision not in (IdeaState.ACCEPTED, IdeaState.REJECTED, IdeaState.DRAFT):
        raise ServiceError("Accept or reject the idea.")
    before = idea.state
    idea.state = decision
    idea.reject_reason = reason.strip()[:300] if decision == IdeaState.REJECTED else ""
    idea.save(update_fields=["state", "reject_reason", "updated_at"])
    audit.record(
        "screen_idea.decided",
        "screen_idea",
        idea.pk,
        actor=actor,
        before={"state": before},
        after={"state": decision},
    )
    return idea


def _locator(screen: Screen, region=None) -> dict:
    return {
        "source": str(screen.source_id),
        "screen": str(screen.pk),
        "label": screen.label,
        "region": region,
    }


def to_plan(
    document: SourceDocument,
    actor,
    plan: TestPlan,
    *,
    idea_ids: list | None = None,
    flow: UserFlow | None = None,
) -> list[str]:
    """Turn ideas a person accepted, or one flow, into cases in the plan's draft. Returns the
    new cases' display IDs. Each case cites the screen (and region) it came from instead of a
    requirement; it can be linked to a requirement later in the plan."""
    if plan.project_id != document.project_id:
        raise ServiceError("Choose a plan in this project.")
    draft = plans.draft_of(plan)
    created: list[str] = []
    with transaction.atomic():
        if flow is not None:
            created.append(_flow_case(draft, actor, flow))
        else:
            ideas = list(
                ScreenIdea.objects.filter(
                    pk__in=idea_ids or [], screen__source=document, state=IdeaState.ACCEPTED
                ).select_related("screen")
            )
            if not ideas:
                raise ServiceError("Accept at least one idea first.")
            for idea in ideas:
                revision = plans.add_case(
                    draft,
                    actor,
                    title=idea.title,
                    steps=list(idea.steps),
                    expected=idea.expected,
                    preconditions=f"On screen {idea.screen.name}.",
                    origin=Origin.AI,
                    source_locator=_locator(idea.screen, idea.region),
                )
                idea.state, idea.case_revision_id = IdeaState.USED, revision.pk
                idea.save(update_fields=["state", "case_revision_id", "updated_at"])
                created.append(
                    format_display_id(CounterKind.TEST_CASE, revision.test_case.display_no)
                )
        audit.record(
            "screen.cases_drafted",
            "source_document",
            document.pk,
            actor=actor,
            after={"plan": str(plan.pk), "cases": created},
        )
    return created


def _flow_case(draft, actor, flow: UserFlow) -> str:
    """One end-to-end case for the flow, reviewed like any AI draft before the plan is
    approved."""
    screens = {str(s.pk): s for s in Screen.objects.filter(source_id=flow.source_id)}
    steps = []
    for step in flow.steps:
        screen = screens.get(str(step.get("screen_id")))
        where = screen.name if screen else "the next screen"
        steps.append(f"On {where}: {step.get('action', '').strip()}")
    last = screens.get(str(flow.steps[-1].get("screen_id"))) if flow.steps else None
    revision = plans.add_case(
        draft,
        actor,
        title=flow.name,
        steps=steps,
        expected=f"The person reaches {last.name if last else 'the last screen'} and the task "
        "is done.",
        review_state=ReviewState.DRAFT,
        origin=Origin.AI,
        source_locator={"source": str(flow.source_id), "flow": str(flow.pk)},
    )
    return format_display_id(CounterKind.TEST_CASE, revision.test_case.display_no)
