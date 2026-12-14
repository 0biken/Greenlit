"""Import draft defects from a legacy QA report (F4, M7-05)."""

from uuid import UUID

from django.db import transaction

from apps.ai import checks, client, drafts, usage
from apps.ai.features import DRAFT_IMPORTED_DEFECTS
from apps.core.choices import Origin, ReviewState
from apps.core.jobs import JobFailure, enqueue, job_handler
from apps.core.models import CounterKind, Job, JobState
from apps.core.numbering import format_display_id
from apps.core.services import ServiceError
from apps.defects import status
from apps.defects.models import Defect, QaStatus, TrackerStatus
from apps.sources import parsing
from apps.sources.models import SourceDocument, SourceExtraction, SourceKind, SourceState

OPEN_BUGS_MAX = 200


def queue_import(document: SourceDocument, actor) -> SourceDocument:
    if document.kind != SourceKind.QA_REPORT:
        raise ServiceError("Only a QA report can be imported as defects.")
    if (
        document.state != SourceState.READY
        or not SourceExtraction.objects.filter(document=document).exists()
    ):
        raise ServiceError("Wait for the QA report to finish reading before importing it.")
    if Defect.objects.filter(
        project=document.project, triage__source_document_id=str(document.pk)
    ).exists():
        raise ServiceError("This report has already been imported.", code="conflict")
    with transaction.atomic():
        document = SourceDocument.objects.select_for_update().get(pk=document.pk)
        current = Job.objects.filter(pk=document.job_id, kind="import_report").first()
        if current and (
            current.state in (JobState.QUEUED, JobState.RUNNING)
            or (current.state == JobState.FAILED and current.finished_at is None)
        ):
            raise ServiceError("This report is already being imported.", code="conflict")
        usage.ensure_allowance(document.org_id)
        job = enqueue(
            "import_report", org_id=document.org_id, user=actor, source_id=str(document.pk)
        )
        document.job_id = job.pk
        document.save(update_fields=["job_id", "updated_at"])
    return document


def _existing(document: SourceDocument) -> list[dict]:
    rows = Defect.objects.filter(
        project=document.project,
        review_state=ReviewState.ACCEPTED,
        tracker_status__in=(TrackerStatus.OPEN, TrackerStatus.IN_PROGRESS),
    ).exclude(qa_status__in=(QaStatus.WONT_FIX, QaStatus.DEFERRED, QaStatus.VERIFIED))
    return [
        {
            "display_id": format_display_id(CounterKind.DEFECT, row.display_no),
            "title": row.title,
        }
        for row in rows.order_by("-created_at")[:OPEN_BUGS_MAX]
    ]


@job_handler("import_report", max_retries=1)
def import_report(job, source_id: str) -> None:
    document = (
        SourceDocument.objects.filter(
            pk=source_id, kind=SourceKind.QA_REPORT, state=SourceState.READY
        )
        .select_related("project")
        .first()
    )
    extraction = SourceExtraction.objects.filter(document_id=source_id).first()
    if document is None or extraction is None:
        return
    if Defect.objects.filter(
        project=document.project, triage__source_document_id=source_id
    ).exists():
        return  # the worker may deliver the same job more than once

    existing = _existing(document)
    open_ids = {row["display_id"] for row in existing}
    doc = checks.Document(extraction.text)
    sections = extraction.sections or [{"start": 0, "end": len(extraction.text), "heading": ""}]
    drafts_to_create = []
    seen_quotes = set()
    for index, section in enumerate(sections, start=1):
        job.set_progress(index - 1, len(sections), f"Reviewing report section {index}")
        try:
            result = client.run(
                DRAFT_IMPORTED_DEFECTS,
                org_id=document.org_id,
                document=extraction.text[section["start"] : section["end"]],
                existing=existing,
                source_id=document.pk,
                job_id=job.pk,
            )
        except (usage.AiBlocked, client.AiUnavailable) as error:
            raise JobFailure(error.message) from error
        kept, dropped = checks.check_imported_defects(
            result.reply,
            doc,
            open_ids=open_ids,
            section=(section["start"], section["end"]),
        )
        client.record_drops(result.call, dropped)
        for item in kept:
            if item["reported_text"] in seen_quotes:
                continue
            seen_quotes.add(item["reported_text"])
            drafts_to_create.append((result.call, item))
    with transaction.atomic():
        page_images: dict[int, list[UUID]] = {
            int(page["page"]): [UUID(fid) for fid in page.get("image_file_ids", [])]
            for page in (extraction.pages or [])
            if page.get("image_file_ids")
        }
        for call, item in drafts_to_create:
            source_page = parsing.page_of(extraction.pages, item["reported_text_start"])
            evidence_ids = page_images.get(source_page, [])
            defect = status.create_defect(
                document.project,
                document.created_by,
                title=item["title"],
                steps="\n".join(f"{i}. {step}" for i, step in enumerate(item["steps"], 1)),
                expected=item["expected"],
                actual=item["actual"],
                severity=item["severity"],
                evidence_file_ids=evidence_ids,
                origin=Origin.AI,
                review_state=ReviewState.DRAFT,
            )
            defect.reporter_note = item["reported_text"]
            defect.job_id = job.pk
            defect.triage = {
                "state": "drafted",
                "severity_suggestion": item["severity"],
                "severity_reason": item["severity_text"],
                "pointers": [],
                "duplicates": item["duplicates"],
                "suggested_assignee": None,
                "source_document_id": source_id,
                "source_title": document.title,
                "source_page": source_page,
                "call_id": str(call.pk),
            }
            defect.save(update_fields=["reporter_note", "job_id", "triage", "updated_at"])
            drafts.note_draft(
                call,
                "defect",
                defect.pk,
                {"possible_duplicate_of": item["duplicates"]},
            )
    job.set_progress(
        len(sections),
        len(sections),
        f"Drafted {len(drafts_to_create)} defects for review",
    )
