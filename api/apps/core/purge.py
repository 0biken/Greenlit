"""Nightly 30-day soft-delete purge job (M9-07).

Tenant models soft-delete by setting `deleted_at`. After `PURGE_AFTER_DAYS` days, this job
permanently removes expired rows for one organisation inside its RLS scope, in leaf-to-parent
order so foreign-key constraints are respected.

A row that another row still points at through a protected foreign key is kept, so one such row
cannot roll back the whole organisation's purge. Retests are the exception: they are never
soft-deleted and go with their defect (decision 015). The database refuses to delete one before
its defect has been deleted for `PURGE_AFTER_DAYS` days.
"""

from datetime import datetime, timedelta

from django.db import transaction
from django.db.models import PROTECT, Exists, OuterRef
from django.db.models.deletion import get_candidate_relations_to_delete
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


def _unreferenced(rows, *, ignoring=None):
    """`rows` without those a protected foreign key, on a live or deleted row, still points at.

    References from the `ignoring` model do not count.
    """
    for relation in get_candidate_relations_to_delete(rows.model._meta):
        if relation.on_delete is PROTECT and relation.related_model is not ignoring:
            field = relation.field
            pointing = relation.related_model._base_manager.filter(
                **{field.attname: OuterRef(field.target_field.attname)}
            )
            rows = rows.exclude(Exists(pointing))
    return rows


def _purgeable(model, org_id, cutoff):
    """The rows of `model` that this run may remove."""
    from apps.defects.models import Defect, Retest

    expired = {"org_id": org_id, "deleted_at__lte": cutoff}
    if model is Retest:
        # The retests of the defects this run is about to remove.
        defects = _unreferenced(Defect.all_objects.filter(**expired), ignoring=Retest)
        return Retest.all_objects.filter(org_id=org_id, defect__in=defects)
    return _unreferenced(model.all_objects.filter(**expired))


def purge_org_deleted(
    org_id, *, now: datetime | None = None, days: int = PURGE_AFTER_DAYS
) -> dict[str, int]:
    """Hard-delete soft-deleted rows older than `days` for `org_id`."""
    cutoff = (now or timezone.now()) - timedelta(days=days)
    removed: dict[str, int] = {}
    with transaction.atomic():
        for model in _purge_models():
            deleted_count, _ = _purgeable(model, org_id, cutoff).delete()
            if deleted_count:
                removed[model._meta.label] = deleted_count
    return removed


@job_handler("purge", max_retries=2)
def run_purge(job) -> None:
    """Celery beat entry point: purge expired soft-deleted records for this organisation."""
    removed = purge_org_deleted(job.org_id)
    total = sum(removed.values())
    job.set_progress(total, total, f"Purged {total} expired records")
