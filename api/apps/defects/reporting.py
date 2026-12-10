"""Bugs reported from evidence (FR-DEF-07, FR-DEF-08; AI §3 F6).

A tester or project manager gives screenshots or one screen recording and a short note. The bug
is filed at once, origin AI and review state draft, shown as "Needs triage", with the evidence
attached. A job then asks the AI to write the report from the evidence. Until a person triages
it (confirms the fields, sets the severity and the developer) it counts towards nothing: facts,
readiness, ageing and the developer's Inbox all read accepted defects only, and no developer is
told about it.

`Defect.triage` holds what the person triaging is shown:
    state               waiting | drafting | drafted | failed
    severity_suggestion "" or a severity, only with a reason (AI §3 F6 must)
    severity_reason     what in the evidence or note shows it
    pointers            [{evidence_id, label, region, at_seconds, note}]
    duplicates          [BUG-n], open bugs that look the same; never merged
    suggested_assignee  user id from the records (the AI never picks one), or null
    call_id             the AI call that drafted it
"""

from collections.abc import Iterable
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from apps.core import audit
from apps.core.choices import Origin, Priority, ReviewState
from apps.core.jobs import enqueue
from apps.core.models import Membership, MembershipStatus, Project
from apps.core.policy import Action, can, visible_projects
from apps.core.services import ServiceError
from apps.defects import status
from apps.defects.models import Defect, DefectReviewState, QaStatus, TrackerStatus
from apps.files.models import FileState, StoredFile
from apps.files.types import TYPES
from apps.runs.models import CaseResult, Evidence, EvidenceLink, EvidenceTarget, Release

JOB = "draft_defect"
NOTE_MAX = 2000
FILES_MAX = 10
RECORDING_MAX_BYTES = 20 * 1024 * 1024  # sent inline to the model (ARCH §7)
IMAGE_TYPES = ("png", "jpeg", "webp", "gif")
RECORDING_TYPES = ("mp4", "webm", "mov")
REFUSED = (FileState.REJECTED, FileState.INFECTED)
TEST_DATA_NOTICE = (
    "Screenshots, recordings and the note are sent to the AI provider. Use test data, with no "
    "real customer names, card numbers or personal details."
)


def is_recording(stored: StoredFile) -> bool:
    return stored.detected_type in RECORDING_TYPES or (
        not stored.detected_type and stored.declared_mime.startswith("video/")
    )


def _kind_of(stored: StoredFile) -> str:
    """image, recording, or "" for anything the model is not sent."""
    claimed = stored.detected_type or next(
        (k for k, t in TYPES.items() if t.mime == stored.declared_mime), ""
    )
    if claimed in IMAGE_TYPES:
        return "image"
    if claimed in RECORDING_TYPES:
        return "recording"
    return ""


def _files(project: Project, file_ids: list[UUID]) -> list[StoredFile]:
    if not file_ids:
        raise ServiceError("Add a screenshot or a screen recording of the bug.", code="evidence")
    if len(file_ids) > FILES_MAX:
        raise ServiceError(f"Add up to {FILES_MAX} files.")
    if len(set(file_ids)) != len(file_ids):
        raise ServiceError("The same file is listed twice.")
    found = {f.pk: f for f in StoredFile.objects.filter(project=project, pk__in=file_ids)}
    if len(found) != len(file_ids):
        raise ServiceError("One of the files is not in this project.")
    files = [found[i] for i in file_ids]
    kinds = [_kind_of(f) for f in files]
    if any(f.kind != "evidence" for f in files) or "" in kinds:
        raise ServiceError(
            "Use PNG, JPEG, WebP or GIF screenshots, or an MP4, WebM or MOV recording."
        )
    if kinds.count("recording") > 1:
        raise ServiceError("Add one screen recording at most.")
    sizes = [f.size_bytes for f, k in zip(files, kinds, strict=True) if k == "recording"]
    if any(size > RECORDING_MAX_BYTES for size in sizes):
        raise ServiceError("The recording is over 20 MB. Trim it to the part that shows the bug.")
    if any(f.state in REFUSED for f in files):
        raise ServiceError("One of the files was refused. Upload it again or choose another.")
    return files


def _title(note: str) -> str:
    first = note.strip().splitlines()[0].strip()
    sentence = first.split(". ")[0].rstrip(".")
    return (sentence[:117] + "...") if len(sentence) > 120 else sentence


def report_bug(
    project: Project,
    actor,
    *,
    note: str,
    evidence_file_ids: Iterable[UUID],
    release: Release | None = None,
    found_in_result: CaseResult | None = None,
) -> Defect:
    """File the bug now, marked Needs triage, and queue the AI to write it up."""
    note = note.strip()
    if not note:
        raise ServiceError("Say in a sentence or two what went wrong.")
    if len(note) > NOTE_MAX:
        raise ServiceError(f"Keep the note under {NOTE_MAX} characters.")
    file_ids = list(evidence_file_ids)
    files = _files(project, file_ids)
    with transaction.atomic():
        defect = status.create_defect(
            project,
            actor,
            title=_title(note),
            actual=note,
            severity=Priority.MEDIUM,  # a placeholder: triage sets the real one
            release=release,
            found_in_result=found_in_result,
            evidence_file_ids=file_ids,
            origin=Origin.AI,
            review_state=ReviewState.DRAFT,
        )
        defect.reporter_note = note
        defect.triage = {"state": "waiting", "suggested_assignee": None}
        defect.save(update_fields=["reporter_note", "triage", "updated_at"])
        if all(f.state == FileState.AVAILABLE for f in files):
            start_drafting(defect, actor)
    return defect


def evidence_files(defect: Defect) -> list[tuple[Evidence, StoredFile]]:
    """The defect's evidence in the order it was attached, with its file."""
    ids = EvidenceLink.objects.filter(
        target_type=EvidenceTarget.DEFECT, target_id=defect.pk
    ).values_list("evidence_id", flat=True)
    rows = Evidence.objects.filter(pk__in=list(ids)).select_related("file").order_by("display_no")
    return [(e, e.file) for e in rows]


def start_drafting(defect: Defect, actor=None) -> None:
    if defect.review_state != ReviewState.DRAFT or defect.origin != Origin.AI:
        return
    if defect.triage.get("state") == "drafting" and defect.job_id:
        return
    job = enqueue(JOB, org_id=defect.org_id, user=actor, defect_id=str(defect.pk))
    defect.job_id = job.pk
    defect.triage = {**defect.triage, "state": "drafting"}
    defect.save(update_fields=["job_id", "triage", "updated_at"])


def files_changed(defect: Defect) -> None:
    """An evidence file's scan finished: draft once every file is ready. A refused file is
    left out of what the model is sent; the bug and its other evidence stay."""
    if defect.triage.get("state") != "waiting":
        return
    states = [f.state for _, f in evidence_files(defect)]
    if states and all(s == FileState.AVAILABLE or s in REFUSED for s in states):
        if all(s in REFUSED for s in states):
            defect.triage = {**defect.triage, "state": "failed"}
            defect.save(update_fields=["triage", "updated_at"])
        else:
            start_drafting(defect, defect.created_by)


def suggest_assignee(project: Project, area: str, *, exclude=None):
    """Who fixed bugs like this before: the last person to fix a bug in the same area, else on
    the project, who can still fix bugs on it. Worked out from the records, never by the AI."""
    fixed = Defect.objects.filter(
        project=project, review_state=ReviewState.ACCEPTED, fixed_by__isnull=False
    )
    tries = [fixed.filter(area__iexact=area)] if area else []
    tries.append(fixed)
    for rows in tries:
        for user_id in rows.order_by("-fixed_at").values_list("fixed_by", flat=True)[:20]:
            if exclude is not None and user_id == exclude:
                continue
            member = Membership.objects.filter(
                user_id=user_id, status=MembershipStatus.ACTIVE
            ).first()
            if (
                member is not None
                and can(member.role, Action.SET_FIXED)
                and visible_projects(Project.objects.filter(pk=project.pk), member).exists()
            ):
                return member.user_id
    return None


TRIAGE_FIELDS = ("title", "steps", "expected", "actual", "area")


def triage(defect: Defect, actor, *, severity: str, assignee=None, **changes) -> Defect:
    """A person confirms the bug (FR-DEF-08): it is accepted, counts from now on, and its
    developer, if one is set, is told."""
    if defect.review_state != ReviewState.DRAFT:
        raise ServiceError("This bug has been triaged already.", code="conflict")
    if severity not in Priority.values:
        raise ServiceError("Choose a severity: Critical, High, Medium or Low.")
    fields = {k: v for k, v in changes.items() if k in TRIAGE_FIELDS}
    if "title" in fields and not fields["title"].strip():
        raise ServiceError("Give the defect a title.")
    now = timezone.now()
    with transaction.atomic():
        before = {"review_state": defect.review_state, "severity": defect.severity}
        for name, value in fields.items():
            setattr(defect, name, value)
        defect.severity = severity
        defect.review_state = ReviewState.ACCEPTED
        defect.assignee = assignee
        defect.assigned_at = now if assignee else None
        defect.save()
        audit.record(
            "defect.triaged",
            "defect",
            defect.pk,
            actor=actor,
            before=before,
            after={
                "review_state": ReviewState.ACCEPTED,
                "severity": severity,
                "assignee": str(assignee.pk) if assignee else None,
                "fields": sorted(fields),
                "took_suggestion": severity == defect.triage.get("severity_suggestion"),
            },
        )
        if assignee is not None:
            status.tell_assignee(defect, now)
    return defect


def dismiss(defect: Defect, actor, reason: str) -> Defect:
    """Not a bug, or the same as another: the draft is rejected and kept for the record."""
    if defect.review_state != ReviewState.DRAFT:
        raise ServiceError("This bug has been triaged already.", code="conflict")
    reason = reason.strip()
    if not reason:
        raise ServiceError("Say why this is not a bug, or which bug it repeats.")
    defect.review_state = ReviewState.REJECTED
    defect.decision_reason = reason[:500]
    defect.decided_by = actor
    defect.save()
    audit.record(
        "defect.dismissed",
        "defect",
        defect.pk,
        actor=actor,
        before={"review_state": ReviewState.DRAFT},
        after={"review_state": ReviewState.REJECTED},
    )
    return defect


def merge_imported_defect(draft: Defect, target: Defect, actor) -> Defect:
    """Merge a report draft into an open defect without overwriting its existing facts."""
    if draft.review_state != DefectReviewState.DRAFT or not draft.triage.get("source_document_id"):
        raise ServiceError("Only a draft imported from a QA report can be merged.")
    if draft.project_id != target.project_id or draft.pk == target.pk:
        raise ServiceError("Choose another defect in this project.")
    with transaction.atomic():
        draft = Defect.objects.select_for_update().get(pk=draft.pk)
        target = Defect.objects.select_for_update().get(pk=target.pk)
        if draft.review_state != DefectReviewState.DRAFT or not draft.triage.get(
            "source_document_id"
        ):
            raise ServiceError("This draft has already been reviewed.", code="conflict")
        if target.qa_status == QaStatus.VERIFIED or target.tracker_status == TrackerStatus.CLOSED:
            raise ServiceError("A report cannot be merged into a closed or verified defect.")

        before, after = {}, {}
        for field in ("steps", "expected", "actual"):
            value = getattr(draft, field)
            if not getattr(target, field) and value:
                before[field] = ""
                after[field] = value
                setattr(target, field, value)
        if after:
            target.save(update_fields=[*after, "updated_at"])

        evidence_ids = list(
            EvidenceLink.objects.filter(
                target_type=EvidenceTarget.DEFECT, target_id=draft.pk
            ).values_list("evidence_id", flat=True)
        )
        for evidence_id in evidence_ids:
            EvidenceLink.objects.get_or_create(
                evidence_id=evidence_id,
                target_type=EvidenceTarget.DEFECT,
                target_id=target.pk,
                defaults={"org_id": target.org_id},
            )
        source_document_id = draft.triage["source_document_id"]
        draft.review_state = DefectReviewState.MERGED
        draft.merged_into = target
        draft.save(update_fields=["review_state", "merged_into", "updated_at"])
        audit.record(
            "defect.merged",
            "defect",
            target.pk,
            actor=actor,
            before=before,
            after={
                **after,
                "merged_from_id": str(draft.pk),
                "source_document_id": source_document_id,
                "source_title": draft.triage.get("source_title", "QA report"),
                "source_page": draft.triage.get("source_page"),
                "evidence_ids": [str(ident) for ident in evidence_ids],
            },
        )
        return target
