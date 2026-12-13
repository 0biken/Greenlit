"""Raising, planning and working through change requests (FR-CHG-01 to 04).

1. A project manager or QA lead raises a request: CR-n, logged. F7 is queued to plan it.
2. F7's tasks arrive as drafts with the impact. A person reviews them: rejects the ones that
   are wrong, edits titles, adds their own.
3. Approving the request accepts every task still in draft. Rejecting it closes it.
4. Accepted tasks are done one by one; developer tasks are assigned like bugs and the developer
   is told. The request is in progress once a task is done and done when all of them are.
Every change is audited.
"""

from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from apps.changes.models import (
    OPEN_STATES,
    ChangeRequest,
    ChangeState,
    ChangeTask,
    TaskKind,
    TaskState,
)
from apps.core import audit
from apps.core.choices import Origin, ReviewState
from apps.core.jobs import enqueue
from apps.core.models import CounterKind, Project
from apps.core.numbering import format_display_id, next_number
from apps.core.services import ServiceError
from apps.inbox.models import NotificationLevel
from apps.runs.models import Release

JOB = "plan_change"
DESCRIPTION_MAX = 8000
EDITABLE = (ChangeState.DRAFT, ChangeState.ANALYSED)


def cr_id(change: ChangeRequest) -> str:
    return format_display_id(CounterKind.CHANGE_REQUEST, change.display_no)


def raise_change(
    project: Project, actor, *, title: str, description: str, release: Release | None = None
) -> ChangeRequest:
    title, description = title.strip(), description.strip()
    if not title:
        raise ServiceError("Give the change request a title.")
    if not description:
        raise ServiceError("Describe the change: what should be different, and for whom.")
    if len(description) > DESCRIPTION_MAX:
        raise ServiceError(f"Keep the description under {DESCRIPTION_MAX} characters.")
    if release is not None and release.project_id != project.pk:
        raise ServiceError("The release belongs to another project.")
    with transaction.atomic():
        change = ChangeRequest.objects.create(
            org_id=project.org_id,
            project=project,
            release=release,
            display_no=next_number(project.pk, project.org_id, CounterKind.CHANGE_REQUEST),
            title=title[:200],
            description=description,
            raised_by=actor,
            created_by=actor,
        )
        audit.record(
            "change.raised",
            "change_request",
            change.pk,
            actor=actor,
            after={"no": change.display_no},
        )
        start_planning(change, actor)
    return change


def start_planning(change: ChangeRequest, actor=None) -> None:
    """Queue F7. Tasks it drafted before and no one has touched are replaced."""
    if change.state not in EDITABLE:
        raise ServiceError("The request is decided: its tasks are no longer drafted.")
    job = enqueue(JOB, org_id=change.org_id, user=actor, change_id=str(change.pk))
    change.job_id = job.pk
    change.save(update_fields=["job_id", "updated_at"])


def edit_change(change: ChangeRequest, actor, **fields) -> ChangeRequest:
    if change.state not in EDITABLE:
        raise ServiceError("The request is decided and can no longer be edited.", code="conflict")
    changed = {k: v for k, v in fields.items() if getattr(change, k) != v}
    if "title" in changed and not str(changed["title"]).strip():
        raise ServiceError("Give the change request a title.")
    release = changed.get("release")
    if release is not None and release.project_id != change.project_id:
        raise ServiceError("The release belongs to another project.")
    if not changed:
        return change
    with transaction.atomic():
        for name, value in changed.items():
            setattr(change, name, value)
        change.save()
        audit.record(
            "change.edited",
            "change_request",
            change.pk,
            actor=actor,
            after={"fields": sorted(changed)},
        )
        if "description" in changed or "title" in changed:
            start_planning(change, actor)  # FR-CHG-02: replanned when the text changes
    return change


def _next_position(change: ChangeRequest) -> int:
    top = change.tasks.aggregate(top=Max("position"))["top"]
    return (top or 0) + 1


def add_task(
    change: ChangeRequest, actor, *, kind: str, title: str, detail: str = "", refs=()
) -> ChangeTask:
    if change.state in (ChangeState.DONE, ChangeState.REJECTED):
        raise ServiceError("The request is closed.", code="conflict")
    if kind not in TaskKind.values:
        raise ServiceError("Choose what kind of task this is.")
    if not title.strip():
        raise ServiceError("Give the task a title.")
    from apps.changes.planning import known_ids

    refs = list(dict.fromkeys(refs))
    unknown = [r for r in refs if r not in known_ids(change.project)]
    if unknown:
        raise ServiceError(f"Not in this project: {', '.join(unknown[:5])}.")
    accepted = change.state in OPEN_STATES
    task = ChangeTask.objects.create(
        org_id=change.org_id,
        change_request=change,
        position=_next_position(change),
        kind=kind,
        title=title.strip()[:200],
        detail=detail.strip(),
        refs=refs,
        review_state=ReviewState.ACCEPTED if accepted else ReviewState.DRAFT,
        origin=Origin.HUMAN,
        created_by=actor,
    )
    if accepted and change.state == ChangeState.DONE:
        change.state = ChangeState.IN_PROGRESS
        change.save(update_fields=["state", "updated_at"])
    audit.record("change.task_added", "change_task", task.pk, actor=actor, after={"kind": kind})
    return task


def review_task(task: ChangeTask, actor, *, decision: str | None = None, **fields) -> ChangeTask:
    """Before approval: keep (accept) or reject a drafted task, or edit its title or detail."""
    change = task.change_request
    if change.state not in EDITABLE:
        raise ServiceError(
            "The request is decided; its tasks are no longer reviewed.", code="conflict"
        )
    if decision is not None:
        if decision not in (ReviewState.ACCEPTED, ReviewState.REJECTED, ReviewState.DRAFT):
            raise ServiceError("Choose keep or reject.")
        task.review_state = decision
    for name in ("title", "detail"):
        if name in fields:
            value = str(fields[name]).strip()
            if name == "title" and not value:
                raise ServiceError("Give the task a title.")
            setattr(task, name, value)
    task.touched = True
    task.save()
    audit.record(
        "change.task_reviewed",
        "change_task",
        task.pk,
        actor=actor,
        after={"review_state": task.review_state, "fields": sorted(fields)},
    )
    return task


def decide(change: ChangeRequest, actor, *, approve: bool, reason: str = "") -> ChangeRequest:
    """FR-CHG-04: approving accepts every task still in draft; rejecting closes the request."""
    if change.state not in EDITABLE:
        raise ServiceError("The request is decided already.", code="conflict")
    if not approve and not reason.strip():
        raise ServiceError("Say why the change is rejected.")
    now = timezone.now()
    with transaction.atomic():
        if approve:
            if not change.tasks.exclude(review_state=ReviewState.REJECTED).exists():
                raise ServiceError("Keep or add at least one task before approving.")
            change.tasks.filter(review_state=ReviewState.DRAFT).update(
                review_state=ReviewState.ACCEPTED, updated_at=now
            )
            change.state = ChangeState.APPROVED
        else:
            change.state = ChangeState.REJECTED
            change.decision_reason = reason.strip()[:1000]
        change.decided_by, change.decided_at = actor, now
        change.save()
        audit.record(
            "change.approved" if approve else "change.rejected",
            "change_request",
            change.pk,
            actor=actor,
            after={"state": change.state},
        )
        if approve:
            for task in change.tasks.filter(
                review_state=ReviewState.ACCEPTED, assignee__isnull=False
            ):
                _tell(task, now)
    return change


def _tell(task: ChangeTask, now) -> None:
    """The assignee is told once per assignment, as for bugs (`defects.status.tell_assignee`),
    with an immediate email carrying only IDs, titles and links (SEC §10)."""
    from django.conf import settings

    from apps.core.email import send_transactional_email
    from apps.inbox.reminders import notify_once

    assignee = task.assignee

    def _email() -> None:
        if assignee is None or assignee.notification_email_undeliverable:
            return
        change = task.change_request
        display_id = cr_id(change)
        url = f"{settings.FRONTEND_URL.rstrip('/')}/{change.project.key.lower()}/changes"
        send_transactional_email(
            f"Greenlit: {display_id} task assigned to you",
            "\n".join(
                [
                    f"{display_id} ({change.project.key}): {task.title}",
                    "",
                    f"Open in Greenlit: {url}",
                ]
            ),
            assignee.email,
        )

    notify_once(
        task.org_id,
        task.assignee_id,
        NotificationLevel.ASSIGNED,
        "change_task",
        task.pk,
        task.assigned_at.isoformat() if task.assigned_at else now.isoformat(),
        now,
        email=_email,
    )


def assign_task(task: ChangeTask, actor, assignee) -> ChangeTask:
    """Developer tasks are assigned like bugs (FR-CHG-04); QA tasks may be too."""
    change = task.change_request
    if change.state in (ChangeState.DONE, ChangeState.REJECTED):
        raise ServiceError("The request is closed.", code="conflict")
    if task.review_state == ReviewState.REJECTED:
        raise ServiceError("That task was rejected.")
    if task.assignee_id == (assignee.pk if assignee else None):
        return task
    now = timezone.now()
    task.assignee = assignee
    task.assigned_at = now if assignee else None
    task.save()
    audit.record(
        "change.task_assigned",
        "change_task",
        task.pk,
        actor=actor,
        after={"assignee": str(assignee.pk) if assignee else None},
    )
    if assignee is not None and change.state in OPEN_STATES:
        _tell(task, now)
    return task


def set_task_done(task: ChangeTask, actor, done: bool) -> ChangeTask:
    change = task.change_request
    if change.state not in (*OPEN_STATES, ChangeState.DONE):
        raise ServiceError("Approve the change request before working through its tasks.")
    if task.review_state != ReviewState.ACCEPTED:
        raise ServiceError("Only an accepted task can be done.")
    target = TaskState.DONE if done else TaskState.TODO
    if task.state == target:
        return task
    now = timezone.now()
    with transaction.atomic():
        task.state, task.state_at = target, now
        task.done_by, task.done_at = (actor, now) if done else (None, None)
        task.save()
        accepted = change.tasks.filter(review_state=ReviewState.ACCEPTED)
        if not accepted.filter(state=TaskState.TODO).exists():
            change.state = ChangeState.DONE
        else:
            change.state = ChangeState.IN_PROGRESS
        change.save(update_fields=["state", "updated_at"])
        audit.record(
            "change.task_done" if done else "change.task_reopened",
            "change_task",
            task.pk,
            actor=actor,
            after={"state": task.state, "change_state": change.state},
        )
    return task


def open_tasks_for_release(release: Release):
    """Accepted tasks not done yet on approved requests for this release: readiness risks."""
    return ChangeTask.objects.filter(
        change_request__release=release,
        change_request__state__in=OPEN_STATES,
        review_state=ReviewState.ACCEPTED,
        state=TaskState.TODO,
    ).select_related("change_request")
