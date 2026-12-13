"""Nightly 30-day soft-delete purge job (M9-07).

Tenant models soft-delete by setting `deleted_at`. After `PURGE_AFTER_DAYS` days, this job
permanently removes expired rows for one organisation inside its RLS scope, in leaf-to-parent
order so foreign-key constraints are respected.
"""

from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone

from apps.core.jobs import job_handler

PURGE_AFTER_DAYS = 30


def _purge_models():
    """Tenant models ordered from leaf tables up to parents."""
    from apps.changes.models import ChangeRequest, ChangeTask
    from apps.core.models import Invitation, Project, ProjectMember
    from apps.defects.models import Defect, Retest
    from apps.inbox.models import Notification, Snooze
    from apps.plans.models import TestPlan
    from apps.requirements.models import Requirement
    from apps.runs.models import CaseResult, Release, TestRun

    return (
        ProjectMember,
        Invitation,
        Snooze,
        Notification,
        ChangeTask,
        ChangeRequest,
        Retest,
        Defect,
        CaseResult,
        TestRun,
        Release,
        Requirement,
        TestPlan,
        Project,
    )


def purge_org_deleted(
    org_id, *, now: datetime | None = None, days: int = PURGE_AFTER_DAYS
) -> dict[str, int]:
    """Hard-delete soft-deleted rows older than `days` for `org_id`."""
    cutoff = (now or timezone.now()) - timedelta(days=days)
    removed: dict[str, int] = {}
    with transaction.atomic():
        for model in _purge_models():
            deleted_count, _ = model.all_objects.filter(
                org_id=org_id, deleted_at__lte=cutoff
            ).delete()
            if deleted_count:
                removed[model._meta.label] = deleted_count
    return removed


@job_handler("purge", max_retries=2)
def run_purge(job) -> None:
    """Celery beat entry point: purge expired soft-deleted records for this organisation."""
    removed = purge_org_deleted(job.org_id)
    total = sum(removed.values())
    job.set_progress(total, total, f"Purged {total} expired records")
