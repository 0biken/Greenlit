"""Reading sources: the list, and one source with its text and the drafts made from it."""

from typing import Any

from django.db.models import Count

from apps.ai import drafts, usage
from apps.ai.models import AiCall, AiDraft, AiDroppedItem
from apps.core.choices import ReviewState
from apps.core.jobs import describe
from apps.core.models import CounterKind, Job, JobState, Membership, Project, display_name
from apps.core.numbering import format_display_id
from apps.core.paging import Page
from apps.core.policy import Action, can
from apps.defects.models import Defect
from apps.files.models import FileState
from apps.inbox.services import LEADS
from apps.requirements.models import Requirement
from apps.sources.models import SourceDocument, SourceExtraction, SourceKind, SourceState


def _state(document: SourceDocument, screens=None) -> tuple[str, str]:
    """The state to show, and why it failed. A file the scan refused fails its source."""
    file = document.file
    if document.kind == SourceKind.SCREENSHOT_SET:
        screens = (
            screens
            if screens is not None
            else list(document.screenshots.select_related("file").order_by("position"))
        )
        refused = next(
            (
                screen.file
                for screen in screens
                if screen.file.state in (FileState.REJECTED, FileState.INFECTED)
            ),
            None,
        )
        if refused:
            return SourceState.FAILED, refused.rejection_reason or "A screenshot was refused."
        if screens and all(screen.file.state == FileState.AVAILABLE for screen in screens):
            return SourceState.READY, ""
        return SourceState.WAITING, ""
    if (
        document.state == SourceState.WAITING
        and file
        and file.state
        in (
            FileState.REJECTED,
            FileState.INFECTED,
        )
    ):
        return SourceState.FAILED, file.rejection_reason or "This file was refused."
    return document.state, document.failure


def _row(
    document: SourceDocument, counts: dict, jobs: dict, *, include_screens: bool = False
) -> dict:
    screens = list(document.screenshots.all())
    state, failure = _state(document, screens)
    row: dict[str, Any] = {
        "id": document.pk,
        "title": document.title,
        "kind": document.kind,
        "state": state,
        "failure": failure,
        "pages": document.page_count,
        "pasted": document.kind == SourceKind.PRD and document.file_id is None,
        "file_name": document.file.original_name if document.file else None,
        "test_data_confirmed": document.test_data_confirmed,
        "added_by": display_name(document.created_by),
        "added_at": document.created_at,
        "drafts": counts.get((document.pk, ReviewState.DRAFT), 0),
        "accepted": counts.get((document.pk, ReviewState.ACCEPTED), 0),
        "rejected": counts.get((document.pk, ReviewState.REJECTED), 0),
        "job": describe(jobs.get(document.job_id)),
        "screenshot_count": len(screens),
        "imported_defects": Defect.objects.filter(
            project=document.project, triage__source_document_id=str(document.pk)
        ).count(),
    }
    if include_screens:
        row["screens"] = [
            {
                "id": screen.pk,
                "file_id": screen.file_id,
                "file_name": screen.file.original_name,
                "position": screen.position,
                "title": screen.title,
                "state": screen.file.state,
            }
            for screen in screens
        ]
    return row


def _counts(documents: list[SourceDocument]) -> dict:
    rows = (
        Requirement.objects.filter(source_document__in=documents)
        .values_list("source_document_id", "review_state")
        .annotate(n=Count("id"))
    )
    return {(source, state): n for source, state, n in rows}


def _jobs(documents: list[SourceDocument]) -> dict:
    ids = [d.job_id for d in documents if d.job_id]
    return {job.pk: job for job in Job.objects.filter(pk__in=ids)}


def source_list(project: Project, page: Page) -> list[dict]:
    documents = page.take(
        SourceDocument.objects.filter(project=project)
        .exclude(kind=SourceKind.SCREENSHOT_SET)  # those are listed under Screens
        .select_related("file", "created_by")
        .prefetch_related("screenshots__file")
        .order_by("-created_at", "pk")
    )
    counts, jobs = _counts(documents), _jobs(documents)
    return [_row(d, counts, jobs) for d in documents]


def detail(document: SourceDocument, membership: Membership) -> dict:
    extraction = SourceExtraction.objects.filter(document=document).first()
    requirements = list(Requirement.objects.filter(source_document=document).order_by("display_no"))
    notes = drafts.drafts_for("requirement", [r.pk for r in requirements])
    calls = AiCall.objects.filter(source_id=document.pk)
    gaps: list[str] = []
    for found in calls.order_by("created_at").values_list("gaps", flat=True):
        gaps += [g for g in found if g not in gaps]
    try:
        usage.ensure_allowance(document.org_id)
        allowance_message = ""
    except usage.AiBlocked as error:
        allowance_message = error.message
    pages = (
        [
            {"page": p["page"], "start": p["start"], "text": extraction.text[p["start"] : p["end"]]}
            for p in extraction.pages
        ]
        if extraction
        else []
    )
    role = membership.role
    state, _ = _state(document)
    fast = AiDraft.objects.filter(
        target_type="requirement", target_id__in=[r.pk for r in requirements], fast_accept=True
    ).count()
    import_running = Job.objects.filter(
        pk=document.job_id,
        kind="import_report",
        state__in=(JobState.QUEUED, JobState.RUNNING, JobState.FAILED),
        finished_at__isnull=True,
    ).exists()
    return {
        **_row(document, _counts([document]), _jobs([document]), include_screens=True),
        "text_pages": pages,
        "items": [
            {
                "id": r.pk,
                "number": r.display_no,
                "display_id": format_display_id(CounterKind.REQUIREMENT, r.display_no),
                "title": r.title,
                "text": r.text,
                "priority": r.priority,
                "review_state": r.review_state,
                "origin": r.origin,
                "page": r.source_locator.get("page"),
                "start": r.source_locator.get("start"),
                "end": r.source_locator.get("end"),
                "vague": bool(notes[r.pk].flags.get("vague")) if r.pk in notes else False,
                "possible_duplicate_of": (
                    notes[r.pk].flags.get("possible_duplicate_of") if r.pk in notes else None
                ),
                "assumptions": notes[r.pk].flags.get("assumptions", []) if r.pk in notes else [],
            }
            for r in requirements
        ],
        "gaps": gaps,
        "left_out": AiDroppedItem.objects.filter(call__in=calls).count(),
        "allowance_message": allowance_message,
        # Accepts made in under two seconds each, for whoever answers for the plan (AI §6).
        "fast_accepts": fast if role in LEADS else None,
        "actions": {
            "review": can(role, Action.WRITE_TESTING),
            "import_report": (
                can(role, Action.WRITE_TESTING)
                and document.kind == SourceKind.QA_REPORT
                and state == SourceState.READY
                and not import_running
                and not Defect.objects.filter(
                    project=document.project,
                    triage__source_document_id=str(document.pk),
                ).exists()
            ),
        },
    }
