"""The one place that changes a defect's `tracker_status` or `qa_status` (M5-03, DATA §7).

Transitions Greenlit applies:
1. Setting the tracker status to fixed sets `fixed_at` and, if the QA status is retest_failed,
   resets it to not_retested.
2. A passed retest sets the QA status to verified. A failed retest sets it to retest_failed
   and, in v1, sets the tracker status to open. Both need evidence.
3. Moving the tracker status from fixed or closed back to open or in_progress resets the QA
   status to not_retested; if it was verified, that is counted as a reopen.
4. Won't fix and Deferred need a reason and an approver with that right.
Every change is audited with the fields that changed.
"""

from collections.abc import Iterable
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from apps.core import audit
from apps.core.choices import Origin, Priority, ReviewState
from apps.core.jobs import enqueue
from apps.core.models import CounterKind, Project
from apps.core.numbering import next_number
from apps.core.project_settings import project_settings
from apps.core.services import ServiceError
from apps.defects.models import (
    Defect,
    DefectReviewState,
    QaStatus,
    Retest,
    RetestOutcome,
    TrackerStatus,
)
from apps.runs.models import CaseResult, EvidenceLink, EvidenceTarget, Release
from apps.runs.services import attach_evidence

FIXED_OR_CLOSED = (TrackerStatus.FIXED, TrackerStatus.CLOSED)
OPEN_STATES = (TrackerStatus.OPEN, TrackerStatus.IN_PROGRESS)


def _snapshot(defect: Defect) -> dict:
    return {"tracker_status": defect.tracker_status, "qa_status": defect.qa_status}


def _set_qa(defect: Defect, qa_status: str, now) -> None:
    if defect.qa_status != qa_status:
        defect.qa_status = qa_status
        defect.qa_status_at = now


def _save(
    defect: Defect, actor, before: dict, action: str = "defect.status_changed", **extra
) -> None:
    defect.save()
    audit.record(
        action,
        "defect",
        defect.pk,
        actor=actor,
        before=before,
        after={**_snapshot(defect), **extra},
    )


def create_defect(
    project: Project,
    actor,
    *,
    title: str,
    steps: str = "",
    expected: str = "",
    actual: str = "",
    severity: str = Priority.MEDIUM,
    owner=None,
    assignee=None,
    area: str = "",
    release: Release | None = None,
    found_in_result: CaseResult | None = None,
    evidence_file_ids: Iterable[UUID] = (),
    origin: str = Origin.HUMAN,
    review_state: str = ReviewState.ACCEPTED,
) -> Defect:
    if not title.strip():
        raise ServiceError("Give the defect a title.")
    if severity not in Priority.values and not (
        severity == "" and review_state == ReviewState.DRAFT
    ):
        raise ServiceError("Choose a severity: Critical, High, Medium or Low.")
    if found_in_result is not None:
        if found_in_result.run.project_id != project.pk:
            raise ServiceError("That result belongs to another project.")
        # A defect found in a run belongs to that run's release unless told otherwise.
        release = release or found_in_result.run.release
    if release is not None and release.project_id != project.pk:
        raise ServiceError("The release belongs to another project.")
    file_ids = list(evidence_file_ids)
    with transaction.atomic():
        defect = Defect.objects.create(
            org_id=project.org_id,
            project=project,
            release=release,
            display_no=next_number(project.pk, project.org_id, CounterKind.DEFECT),
            title=title,
            steps=steps,
            expected=expected,
            actual=actual,
            severity=severity,
            owner=owner,
            assignee=assignee,
            assigned_at=timezone.now() if assignee else None,
            area=area,
            found_in_result=found_in_result,
            created_by=actor,
            origin=origin,
            review_state=review_state,
        )
        if file_ids:
            attach_evidence(project, actor, file_ids, [(EvidenceTarget.DEFECT, defect.pk)])
        if found_in_result is not None:
            # FR-RUN-04: the evidence already on the failed result supports the defect too.
            for link in EvidenceLink.objects.filter(
                target_type=EvidenceTarget.CASE_RESULT, target_id=found_in_result.pk
            ):
                EvidenceLink.objects.get_or_create(
                    evidence_id=link.evidence_id,
                    target_type=EvidenceTarget.DEFECT,
                    target_id=defect.pk,
                    defaults={"org_id": project.org_id},
                )
        audit.record(
            "defect.created",
            "defect",
            defect.pk,
            actor=actor,
            after={
                "display_no": defect.display_no,
                "severity": severity,
                "origin": origin,
                "review_state": review_state,
                **_snapshot(defect),
            },
        )
        if assignee is not None and review_state == ReviewState.ACCEPTED:
            tell_assignee(defect, timezone.now())
    return defect


def needs_triage(defect: Defect) -> None:
    """A bug still in Needs triage (or dismissed) is not worked on until a person confirms it
    (FR-DEF-08): no status change, retest, decision or assignment."""
    if defect.review_state != ReviewState.ACCEPTED:
        raise ServiceError("Triage this bug first: confirm it, then set its severity.")


def set_tracker_status(defect: Defect, actor, status: str) -> Defect:
    needs_triage(defect)
    if status not in TrackerStatus.values:
        raise ServiceError("Choose Open, In progress, Fixed or Closed.")
    if status == defect.tracker_status:
        return defect
    now = timezone.now()
    with transaction.atomic():
        defect = Defect.objects.select_for_update().get(pk=defect.pk)
        before = _snapshot(defect)
        previous = defect.tracker_status
        reopened = False
        defect.tracker_status = status
        if status == TrackerStatus.FIXED:  # rule 1
            defect.fixed_at = now
            defect.fixed_by = actor
            if defect.qa_status == QaStatus.RETEST_FAILED:
                _set_qa(defect, QaStatus.NOT_RETESTED, now)
        elif status == TrackerStatus.CLOSED:
            defect.closed_at = now
        if status in OPEN_STATES and previous in FIXED_OR_CLOSED:  # rule 3
            reopened = defect.qa_status == QaStatus.VERIFIED
            _set_qa(defect, QaStatus.NOT_RETESTED, now)
        # A verified defect coming back is a reopen, counted for the reopen-rate guardrail.
        _save(
            defect, actor, before, action="defect.reopened" if reopened else "defect.status_changed"
        )
        if status == TrackerStatus.CLOSED and defect.qa_status == QaStatus.RETEST_FAILED:
            # FR-DEF-05: closed although its last retest failed. That is critical, so the
            # owner and the leads are told now rather than at the next reminders cycle.
            enqueue("reminders", org_id=defect.org_id)
    return defect


def record_retest(
    defect: Defect,
    actor,
    *,
    outcome: str,
    evidence_file_ids: Iterable[UUID],
    build: str = "",
    environment: str = "",
) -> Retest:
    """Rule 2. Evidence is required for a pass and for a fail."""
    needs_triage(defect)
    if outcome not in RetestOutcome.values:
        raise ServiceError("Choose Passed or Failed.")
    file_ids = list(evidence_file_ids)
    if not file_ids:
        raise ServiceError("Attach evidence: a screenshot, recording or log.", code="evidence")
    now = timezone.now()
    with transaction.atomic():
        # Check the status on the locked row, not on the copy the caller holds.
        defect = Defect.objects.select_for_update().select_related("project").get(pk=defect.pk)
        if defect.tracker_status not in FIXED_OR_CLOSED:
            raise ServiceError(
                "This defect hasn't been marked fixed, so there is nothing to retest yet."
            )
        if (
            outcome == RetestOutcome.PASSED
            and project_settings(defect.project)["fixer_cannot_verify"]
            and defect.fixed_by_id == getattr(actor, "pk", None)
        ):
            raise ServiceError(
                "You marked this fixed, so someone else needs to verify it.", code="fixer"
            )
        before = _snapshot(defect)
        retest = Retest.objects.create(
            org_id=defect.org_id,
            defect=defect,
            outcome=outcome,
            tested_by=actor,
            tested_at=now,
            build=build,
            environment=environment,
            created_by=actor,
        )
        attach_evidence(
            defect.project,
            actor,
            file_ids,
            [(EvidenceTarget.RETEST, retest.pk), (EvidenceTarget.DEFECT, defect.pk)],
            environment=environment,
        )
        if outcome == RetestOutcome.PASSED:
            _set_qa(defect, QaStatus.VERIFIED, now)
        else:
            _set_qa(defect, QaStatus.RETEST_FAILED, now)
            defect.tracker_status = TrackerStatus.OPEN  # v1 only
        _save(defect, actor, before, action="defect.retested", retest=str(retest.pk))
    return retest


def decide(defect: Defect, actor, decision: str, reason: str) -> Defect:
    """Rule 4: Won't fix or Deferred, with a reason. The caller checks the approver's role."""
    needs_triage(defect)
    if decision not in (QaStatus.WONT_FIX, QaStatus.DEFERRED):
        raise ServiceError("Choose Won't fix or Deferred.")
    if not reason.strip():
        raise ServiceError("Give a reason. It stays on the record.")
    with transaction.atomic():
        defect = Defect.objects.select_for_update().get(pk=defect.pk)
        before = _snapshot(defect)
        _set_qa(defect, decision, timezone.now())
        defect.decision_reason = reason.strip()
        defect.decided_by = actor
        _save(defect, actor, before, action="defect.decided")
    return defect


EDITABLE = ("title", "steps", "expected", "actual", "severity", "owner", "release", "area")


def delete_defect(defect: Defect, actor) -> None:
    """Move a defect to the trash: it counts nowhere, can be restored for 30 days, and is then
    erased with its retests (decision 015)."""
    with transaction.atomic():
        defect = Defect.objects.select_for_update().get(pk=defect.pk)
        if Defect.objects.filter(merged_into=defect).exists():
            # The report merged into this one lives on only here, so it would be lost with it.
            raise ServiceError(
                "Another bug was merged into this one, so it can't be deleted. "
                "Close it, or mark it Won't fix."
            )
        defect.delete()
        audit.record(
            "defect.deleted", "defect", defect.pk, actor=actor, before={"title": defect.title}
        )


def assign_defect(defect: Defect, actor, assignee) -> Defect:
    """Give a defect to the developer who will fix it, or take it away (assignee None).

    The assignee must be able to set it Fixed and see the project; the caller checks that
    (`views._member_on_project`). The assignee is told once per assignment, so assigning the
    same person again does not tell them twice."""
    needs_triage(defect)
    if defect.assignee_id == (assignee.pk if assignee else None):
        return defect
    now = timezone.now()
    with transaction.atomic():
        before = {"assignee": str(defect.assignee_id) if defect.assignee_id else None}
        defect.assignee = assignee
        defect.assigned_at = now if assignee else None
        defect.save(update_fields=["assignee", "assigned_at", "updated_at"])
        audit.record(
            "defect.assigned",
            "defect",
            defect.pk,
            actor=actor,
            before=before,
            after={"assignee": str(assignee.pk) if assignee else None},
        )
        if assignee is not None and defect.review_state == ReviewState.ACCEPTED:
            tell_assignee(defect, now)
    return defect


def tell_assignee(defect: Defect, now) -> None:
    """A notification record for the assignee, plus an immediate email (P0-2 / SEC §10:
    IDs, title and link only, never steps or evidence). The cycle is the assignment time,
    so a later reassignment back to them tells them again."""
    from django.conf import settings

    from apps.core.email import send_transactional_email
    from apps.inbox.models import NotificationLevel
    from apps.inbox.reminders import notify_once

    assignee = defect.assignee

    def _email() -> None:
        if assignee is None or assignee.notification_email_undeliverable:
            return
        display_id = f"BUG-{defect.display_no}"
        base = settings.FRONTEND_URL.rstrip("/")
        url = f"{base}/{defect.project.key.lower()}/bugs/{defect.display_no}"
        send_transactional_email(
            f"Greenlit: {display_id} assigned to you",
            "\n".join(
                [
                    f"{display_id} ({defect.project.key}): {defect.title}",
                    "",
                    f"Open in Greenlit: {url}",
                ]
            ),
            assignee.email,
        )

    notify_once(
        defect.org_id,
        defect.assignee_id,
        NotificationLevel.ASSIGNED,
        "defect",
        defect.pk,
        defect.assigned_at.isoformat() if defect.assigned_at else now.isoformat(),
        now,
        email=_email,
    )


def update_defect(defect: Defect, actor, **changes) -> Defect:
    """Edit a defect's own fields (never its two statuses). The audit entry names the fields
    that changed and, for the short ones, their values; it never copies the long text."""
    unknown = set(changes) - set(EDITABLE)
    if unknown:
        raise ServiceError(f"Cannot change: {', '.join(sorted(unknown))}.")
    if "title" in changes and not str(changes["title"]).strip():
        raise ServiceError("Give the defect a title.")
    if "severity" in changes and changes["severity"] not in Priority.values:
        raise ServiceError("Choose a severity: Critical, High, Medium or Low.")
    release = changes.get("release")
    if release is not None and release.project_id != defect.project_id:
        raise ServiceError("The release belongs to another project.")
    changed = [name for name, value in changes.items() if getattr(defect, name) != value]
    if not changed:
        return defect

    def short(d: Defect) -> dict:
        return {
            "severity": d.severity,
            "owner": str(d.owner_id) if d.owner_id else None,
            "release": str(d.release_id) if d.release_id else None,
        }

    with transaction.atomic():
        before = short(defect)
        for name in changed:
            setattr(defect, name, changes[name])
        defect.save()
        audit.record(
            "defect.edited",
            "defect",
            defect.pk,
            actor=actor,
            before=before,
            after={**short(defect), "fields": sorted(changed)},
        )
    return defect


def chip(defect: Defect) -> str:
    """The status chip the web app draws for this defect (its mark and word)."""
    if defect.review_state == ReviewState.DRAFT:
        return "needs_triage"
    if defect.review_state == ReviewState.REJECTED:
        return "dismissed"
    if defect.review_state == DefectReviewState.MERGED:
        return "merged"
    t, q = defect.tracker_status, defect.qa_status
    if q in (QaStatus.WONT_FIX, QaStatus.DEFERRED, QaStatus.VERIFIED):
        return str(q)
    if q == QaStatus.RETEST_FAILED:
        return "retest_failed"
    return "needs_retest" if t in FIXED_OR_CLOSED else "open"


def latest_retest(defect: Defect) -> Retest | None:
    return defect.retests.order_by("-tested_at", "-created_at").first()


def shown_as(defect: Defect) -> str:
    """The label from the DATA §7 table."""
    if defect.review_state == ReviewState.DRAFT:
        return "Needs triage"
    if defect.review_state == ReviewState.REJECTED:
        return "Not a bug"
    if defect.review_state == DefectReviewState.MERGED:
        return "Merged"
    t, q = defect.tracker_status, defect.qa_status
    if q == QaStatus.WONT_FIX:
        return "Won't fix"
    if q == QaStatus.DEFERRED:
        return "Deferred"
    if q == QaStatus.VERIFIED:
        return "Verified"
    if q == QaStatus.RETEST_FAILED:
        if t == TrackerStatus.CLOSED:
            return "Closed, retest failed"
        return "Retest failed" if t == TrackerStatus.FIXED else "Reopened"
    if t == TrackerStatus.FIXED:
        return "Needs retest"
    if t == TrackerStatus.CLOSED:
        return "Closed, unverified"
    return "Open"
