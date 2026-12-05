"""Change tasks that need attention, exposed through the reports recommendation hook."""

from django.db.models import QuerySet

from apps.changes.models import OPEN_STATES, ChangeTask, TaskState
from apps.core.choices import ReviewState
from apps.core.models import CounterKind, Project
from apps.core.numbering import format_display_id
from apps.reports.recommend import Recommendation


def open_release_tasks(projects: QuerySet[Project]) -> list[Recommendation]:
    """Accepted work on an open change request for a release is a release risk."""
    tasks = (
        ChangeTask.objects.filter(
            change_request__project__in=projects,
            change_request__release__isnull=False,
            change_request__state__in=OPEN_STATES,
            review_state=ReviewState.ACCEPTED,
            state=TaskState.TODO,
        )
        .select_related("change_request__release")
        .order_by("change_request__created_at", "position")
    )
    return [
        Recommendation(
            kind="change_task",
            rank=1,
            text=f"{format_display_id(CounterKind.CHANGE_REQUEST, task.change_request.display_no)} "
            f"has an open task: {task.title}.",
            action="open_change",
            refs=[format_display_id(CounterKind.CHANGE_REQUEST, task.change_request.display_no)],
            release=task.change_request.release.name,
        )
        for task in tasks
    ]
