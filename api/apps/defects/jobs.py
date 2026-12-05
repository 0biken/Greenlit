"""The F6 job: write up a bug reported from evidence (AI §3 F6; docs/jobs.md). Arguments are
IDs only.

The model is sent the screenshots and recording, the reporter's note and, when the bug came
from a run, the case's steps and expected result; the project's open bug titles go in as
existing records so it can point out duplicates. What it writes is checked
(`apps.ai.checks.check_defect`) and then fills in the draft bug, which stays in Needs triage.
Fields a person has already changed are left alone.
"""

from apps.ai import checks, client, usage
from apps.ai.features import DRAFT_DEFECT
from apps.ai.providers import Media
from apps.core.choices import Origin, ReviewState
from apps.core.jobs import JobFailure, job_handler
from apps.defects import queries, reporting
from apps.defects.models import Defect, QaStatus, TrackerStatus
from apps.files.models import FileState, StoredFile
from apps.files.storage import get_storage
from apps.files.types import TYPES
from apps.runs.models import EvidenceLink, EvidenceTarget

AI_UNAVAILABLE = (
    "The AI could not write up this bug right now. The bug and its evidence are saved; triage "
    "it from the note, or try again later."
)
OPEN_BUGS_MAX = 200


def file_became_available(stored: StoredFile) -> None:
    """Called by the file service when a scan passes (and by nothing else)."""
    if stored.kind != "evidence":
        return
    defect_ids = EvidenceLink.objects.filter(
        target_type=EvidenceTarget.DEFECT, evidence__file=stored
    ).values_list("target_id", flat=True)
    for defect in Defect.objects.filter(
        pk__in=list(defect_ids), review_state=ReviewState.DRAFT, origin=Origin.AI
    ):
        reporting.files_changed(defect)


def _media(label: str, stored: StoredFile) -> Media:
    with get_storage().open(stored.storage_key) as handle:
        data = handle.read()
    known = TYPES.get(stored.detected_type)
    return Media(label, known.mime if known else stored.declared_mime, data)


def _document(defect: Defect, labels: list[str]) -> str:
    lines = [reporting.TEST_DATA_NOTICE, "", f"Note: {defect.reporter_note}"]
    result = defect.found_in_result
    if result is not None:
        revision = result.case_revision
        lines += ["", f"Found while running the case: {revision.title}", "Case steps:"]
        lines += [f"{i}. {step}" for i, step in enumerate(revision.steps, 1)]
        lines.append(f"Expected: {revision.expected}")
    lines += ["", "Files: " + ", ".join(labels)]
    return "\n".join(lines)


def _open_bugs(defect: Defect) -> list[dict]:
    rows = (
        Defect.objects.filter(
            project_id=defect.project_id,
            review_state=ReviewState.ACCEPTED,
            tracker_status__in=(TrackerStatus.OPEN, TrackerStatus.IN_PROGRESS),
        )
        .exclude(qa_status__in=(QaStatus.WONT_FIX, QaStatus.DEFERRED, QaStatus.VERIFIED))
        .exclude(pk=defect.pk)
        .order_by("-created_at")[:OPEN_BUGS_MAX]
    )
    return [{"display_id": queries.bug_id(d), "title": d.title} for d in rows]


def _failed(defect: Defect) -> None:
    defect.triage = {
        **defect.triage,
        "state": "failed",
        "suggested_assignee": _suggested(defect),
    }
    defect.save(update_fields=["triage", "updated_at"])


def _suggested(defect: Defect) -> str | None:
    user_id = reporting.suggest_assignee(defect.project, defect.area)
    return str(user_id) if user_id else None


@job_handler(reporting.JOB, max_retries=1)
def draft_defect(job, defect_id: str) -> None:
    defect = (
        Defect.objects.filter(pk=defect_id, origin=Origin.AI, review_state=ReviewState.DRAFT)
        .select_related("project", "found_in_result__case_revision")
        .first()
    )
    if defect is None:
        return  # triaged or dismissed before the job ran: nothing to write
    files = [
        (evidence, stored)
        for evidence, stored in reporting.evidence_files(defect)
        if stored.state == FileState.AVAILABLE
    ]
    by_label = {f"E{i}": pair for i, pair in enumerate(files, 1)}
    job.set_progress(0, 2, "Reading the evidence")
    open_bugs = _open_bugs(defect)
    try:
        result = client.run(
            DRAFT_DEFECT,
            org_id=defect.org_id,
            document=_document(defect, list(by_label)),
            existing=open_bugs,
            job_id=job.pk,
            images=tuple(_media(label, stored) for label, (_, stored) in by_label.items()),
        )
    except (usage.AllowanceUsedUp, client.AiUnavailable) as error:
        _failed(defect)
        message = error.message if isinstance(error, usage.AllowanceUsedUp) else AI_UNAVAILABLE
        raise JobFailure(message) from error
    job.set_progress(1, 2, "Checking the report")
    open_ids = {bug["display_id"] for bug in open_bugs}
    kept, dropped = checks.check_defect(
        result.reply,
        labels={label: reporting.is_recording(stored) for label, (_, stored) in by_label.items()},
        open_ids=open_ids,
    )
    client.record_drops(result.call, dropped)

    defect.refresh_from_db()
    if defect.review_state != ReviewState.DRAFT:
        return  # triaged while the model was writing: the person's version stands
    edited = _edited_since_filing(defect)
    changed = []
    for name in ("title", "expected", "actual", "area"):
        if kept[name] and name not in edited:
            setattr(defect, name, kept[name])
            changed.append(name)
    if kept["steps"] and "steps" not in edited:
        defect.steps = "\n".join(f"{i}. {s}" for i, s in enumerate(kept["steps"], 1))
        changed.append("steps")
    defect.triage = {
        "state": "drafted",
        "severity_suggestion": kept["severity"],
        "severity_reason": kept["severity_reason"],
        "pointers": [
            {
                "evidence_id": str(by_label[p["file"]][0].pk),
                "label": p["file"],
                "region": p["region"],
                "at_seconds": p["at_seconds"],
                "note": p["note"],
            }
            for p in kept["evidence"]
        ],
        "duplicates": kept["duplicates"],
        "suggested_assignee": _suggested(defect),
        "call_id": str(result.call.pk),
    }
    defect.save()
    job.set_progress(2, 2, "Ready for triage.")


def _edited_since_filing(defect: Defect) -> set[str]:
    from apps.core.models import AuditEvent

    fields: set[str] = set()
    for event in AuditEvent.objects.filter(
        action="defect.edited", target_type="defect", target_id=defect.pk
    ):
        fields.update((event.after or {}).get("fields", []))
    return fields
