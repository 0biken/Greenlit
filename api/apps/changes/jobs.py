"""The F7 job: plan a change request (AI §3 F7; docs/jobs.md). Arguments are IDs only.

The model is sent the request's title and description, with the project's accepted requirements
and current cases as existing records. Its tasks and impact are checked
(`apps.ai.checks.check_change_plan`): IDs not in the project are taken out. AI tasks no person
has touched are replaced; tasks a person added, kept or edited stay.
"""

from django.db import transaction

from apps.ai import checks, client, usage
from apps.ai.features import PLAN_CHANGE
from apps.changes import planning, services
from apps.changes.models import ChangeRequest, ChangeState, ChangeTask
from apps.core.choices import Origin, ReviewState
from apps.core.jobs import JobFailure, job_handler

AI_UNAVAILABLE = (
    "The AI could not plan this change right now. The request is saved; add tasks by hand or "
    "ask again later."
)


@job_handler(services.JOB, max_retries=1)
def plan_change(job, change_id: str) -> None:
    change = ChangeRequest.objects.filter(pk=change_id).select_related("project").first()
    if change is None or change.state not in services.EDITABLE:
        return
    records = planning.project_records(change.project)
    job.set_progress(0, 2, "Reading the change request")
    try:
        result = client.run(
            PLAN_CHANGE,
            org_id=change.org_id,
            document=f"{change.title}\n\n{change.description}",
            existing=records,
            job_id=job.pk,
        )
    except (usage.AllowanceUsedUp, client.AiUnavailable) as error:
        message = error.message if isinstance(error, usage.AllowanceUsedUp) else AI_UNAVAILABLE
        raise JobFailure(message) from error
    job.set_progress(1, 2, "Checking the tasks")
    kept, dropped = checks.check_change_plan(result.reply, {r["display_id"] for r in records})
    client.record_drops(result.call, dropped)

    with transaction.atomic():
        change = ChangeRequest.objects.select_for_update().get(pk=change.pk)
        if change.state not in services.EDITABLE:
            return  # decided while the model was planning: the person's decision stands
        # Untouched AI drafts are replaced; anything a person kept, edited or added stays.
        ChangeTask.objects.filter(
            change_request=change,
            origin=Origin.AI,
            review_state=ReviewState.DRAFT,
            touched=False,
        ).delete()
        position = services._next_position(change)
        for task in kept["tasks"]:
            ChangeTask.objects.create(
                org_id=change.org_id,
                change_request=change,
                position=position,
                kind=task["kind"],
                title=task["title"][:200],
                detail=task["detail"],
                refs=task["refs"],
                origin=Origin.AI,
                review_state=ReviewState.DRAFT,
                call_id=result.call.pk,
            )
            position += 1
        change.impact = kept["impact"]
        change.call_id = result.call.pk
        change.state = ChangeState.ANALYSED
        change.save()
    tasks = len(kept["tasks"])
    job.set_progress(2, 2, f"{tasks} {'task' if tasks == 1 else 'tasks'} to review.")
