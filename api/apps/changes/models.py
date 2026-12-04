"""Change requests (FR-CHG-01 to 04, AI F7; DATA §3 `change_request`, `change_task`).

A project manager or QA lead raises a change request (CR-n). F7 turns it into tasks for QA
(add or change requirements, write or update cases, rerun cases) and for developers, and states
its impact on the release. The tasks are drafts until a person approves the request; from then
on the accepted tasks are worked through, and open ones on a release are readiness risks.
"""

from django.db import models
from django.utils import timezone

from apps.core.choices import Origin, ReviewState
from apps.core.models import Project, TenantModel
from apps.runs.models import Release


class ChangeState(models.TextChoices):
    DRAFT = "draft"  # raised; the AI has not planned it yet, or could not
    ANALYSED = "analysed"  # tasks and impact drafted, waiting for approval
    APPROVED = "approved"
    IN_PROGRESS = "in_progress"
    DONE = "done"  # every accepted task is done
    REJECTED = "rejected"


OPEN_STATES = (ChangeState.APPROVED, ChangeState.IN_PROGRESS)


class TaskKind(models.TextChoices):
    ADD_REQUIREMENT = "add_requirement"
    CHANGE_REQUIREMENT = "change_requirement"
    WRITE_CASE = "write_case"
    UPDATE_CASE = "update_case"
    RERUN_CASE = "rerun_case"
    DEV_TASK = "dev_task"


QA_KINDS = tuple(k for k in TaskKind.values if k != TaskKind.DEV_TASK)


class TaskState(models.TextChoices):
    TODO = "todo"
    DONE = "done"


class ChangeRequest(TenantModel):
    project = models.ForeignKey(Project, on_delete=models.PROTECT, related_name="+")
    release = models.ForeignKey(
        Release, null=True, blank=True, on_delete=models.PROTECT, related_name="change_requests"
    )
    display_no = models.PositiveIntegerField()
    title = models.CharField(max_length=200)
    description = models.TextField()
    raised_by = models.ForeignKey("core.User", on_delete=models.PROTECT, related_name="+")
    state = models.CharField(max_length=12, choices=ChangeState.choices, default=ChangeState.DRAFT)
    # F7's impact: {"requirements": [REQ-n], "cases": [TC-n], "reruns": [TC-n], "risk": str}
    impact = models.JSONField(default=dict, blank=True)
    call_id = models.UUIDField(null=True, blank=True)
    job_id = models.UUIDField(null=True, blank=True)
    decided_by = models.ForeignKey(
        "core.User", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_reason = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["project", "display_no"], name="change_no_unique")
        ]


class ChangeTask(TenantModel):
    change_request = models.ForeignKey(
        ChangeRequest, on_delete=models.PROTECT, related_name="tasks"
    )
    position = models.PositiveIntegerField()
    kind = models.CharField(max_length=20, choices=TaskKind.choices)
    title = models.CharField(max_length=200)
    detail = models.TextField(blank=True)
    refs = models.JSONField(default=list, blank=True)  # display IDs: REQ-n, TC-n
    assignee = models.ForeignKey(
        "core.User", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    assigned_at = models.DateTimeField(null=True, blank=True)
    state = models.CharField(max_length=6, choices=TaskState.choices, default=TaskState.TODO)
    done_by = models.ForeignKey(
        "core.User", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    done_at = models.DateTimeField(null=True, blank=True)
    review_state = models.CharField(
        max_length=10, choices=ReviewState.choices, default=ReviewState.DRAFT
    )
    origin = models.CharField(max_length=10, choices=Origin.choices, default=Origin.AI)
    call_id = models.UUIDField(null=True, blank=True)
    state_at = models.DateTimeField(default=timezone.now)
    touched = models.BooleanField(default=False)  # a person reviewed or edited this draft

    class Meta:
        ordering = ["position"]
