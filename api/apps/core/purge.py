"""Nightly 30-day soft-delete purge job (M9-07, AP-18).

Tenant models soft-delete by setting `deleted_at`. After `PURGE_AFTER_DAYS` days, this job
permanently removes expired rows for one organisation inside its RLS scope, in leaf-to-parent
order so foreign-key constraints are respected.

A row that another row still points at through a protected foreign key is kept, so one such row
cannot roll back the whole organisation's purge. Retests are the exception: they are never
soft-deleted and go with their defect (decision 015). The database refuses to delete one before
its defect has been deleted for `PURGE_AFTER_DAYS` days.

A deleted project goes as a whole, with everything in it, through `purge_expired_project`
(decision 017).

When an entire organisation is more than `PURGE_AFTER_DAYS` days past soft deletion,
`purge_expired_organisation` (a SECURITY DEFINER function) clears all mutable and frozen tenant
content, uploaded files, logos and photos are deleted from object storage, and the `Organisation` is
tombstoned. The append-only `AuditEvent` / `StaffAuditEvent` ledgers are kept.
"""

import json
import logging
from datetime import datetime, timedelta

from django.db import connection, transaction
from django.db.models import PROTECT, Exists, OuterRef
from django.db.models.deletion import get_candidate_relations_to_delete
from django.utils import timezone

from apps.core import export
from apps.core.jobs import job_handler
from apps.core.models import Job, Organisation, Project
from apps.files import identity
from apps.files.models import StoredFile
from apps.files.storage import get_storage

logger = logging.getLogger(__name__)

PURGE_AFTER_DAYS = 30


def _purge_models():
    """Mutable tenant models ordered from leaf tables up to parents."""
    from apps.ai.models import AiCall, AiDraft, AiDroppedItem
    from apps.changes.models import ChangeRequest, ChangeTask
    from apps.core.models import Invitation, ProjectCounter, ProjectMember
    from apps.defects.models import Defect, Retest
    from apps.inbox.models import Notification, Snooze
    from apps.plans.models import TestPlan
    from apps.requirements.models import Requirement, RequirementRevision
    from apps.runs.models import CaseResult, Evidence, EvidenceLink, Release, TestRun
    from apps.screens.models import Screen, ScreenIdea, UserFlow
    from apps.sources.models import SourceDocument, SourceExtraction, SourceScreenshot

    return (
        EvidenceLink,
        Evidence,
        Retest,
        Defect,
        CaseResult,
        TestRun,
        Release,
        ChangeTask,
        ChangeRequest,
        AiDroppedItem,
        AiDraft,
        AiCall,
        ScreenIdea,
        UserFlow,
        Screen,
        RequirementRevision,
        Requirement,
        SourceScreenshot,
        SourceExtraction,
        SourceDocument,
        Snooze,
        Notification,
        StoredFile,
        ProjectCounter,
        ProjectMember,
        TestPlan,
        Invitation,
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
    org_id,
    *,
    now: datetime | None = None,
    days: int = PURGE_AFTER_DAYS,
    current_job_id=None,
) -> dict[str, int]:
    """Hard-delete soft-deleted rows (or an entire expired org + storage blobs) past `days`."""
    now_ts = now or timezone.now()
    cutoff = now_ts - timedelta(days=days)
    removed: dict[str, int] = {}

    org = Organisation.all_objects.filter(pk=org_id).first()
    org_expired = bool(org is not None and org.deleted_at is not None and org.deleted_at <= cutoff)

    storage_keys: list[str] = []
    if org_expired:
        storage_keys = [
            *StoredFile.all_objects.filter(org_id=org_id).values_list("storage_key", flat=True),
            *identity.all_keys(org_id),
            *export.all_keys(org_id),
        ]

    with transaction.atomic():
        if org_expired and org is not None:
            with connection.cursor() as cursor:
                cursor.execute("SELECT purge_expired_organisation(%s, %s)", [str(org_id), cutoff])
                row = cursor.fetchone()
                payload = row[0] if row else {}
                if isinstance(payload, str):
                    payload = json.loads(payload)
                for tbl, cnt in (payload or {}).items():
                    removed[str(tbl)] = int(cnt)

            jobs_qs = Job.all_objects.filter(org_id=org_id)
            if current_job_id is not None:
                jobs_qs = jobs_qs.exclude(pk=current_job_id)
            deleted_jobs, _ = jobs_qs.delete()
            if deleted_jobs:
                removed["core_job"] = deleted_jobs

            org.name = f"Purged ({org.id})"
            org.ai_enabled = False
            org.suspended_at = org.suspended_at or now_ts
            org.save(update_fields=["name", "ai_enabled", "suspended_at", "updated_at"])
            removed["core.Organisation.purged"] = 1
        else:
            storage_keys = _purge_expired_projects(org_id, cutoff, removed)
            for model in _purge_models():
                rows = _purgeable(model, org_id, cutoff)
                if model is StoredFile:
                    storage_keys += rows.values_list("storage_key", flat=True)
                deleted_count, _ = rows.delete()
                if deleted_count:
                    removed[model._meta.label] = deleted_count

    _delete_blobs(org_id, storage_keys)

    return removed


def _purge_expired_projects(org_id, cutoff: datetime, removed: dict[str, int]) -> list[str]:
    """Erase each project deleted before `cutoff`, count what went, and return its files' keys."""
    storage_keys: list[str] = []
    expired = Project.all_objects.filter(org_id=org_id, deleted_at__lte=cutoff)
    for project_id in list(expired.values_list("pk", flat=True)):
        files = StoredFile.all_objects.filter(project_id=project_id)
        keys = list(files.values_list("storage_key", flat=True))
        with connection.cursor() as cursor:
            cursor.execute("SELECT purge_expired_project(%s, %s)", [str(project_id), cutoff])
            payload = cursor.fetchone()[0]
        if isinstance(payload, str):
            payload = json.loads(payload)
        for table, count in payload.items():
            removed[table] = removed.get(table, 0) + int(count)
        if payload:
            storage_keys += keys
    return storage_keys


def _delete_blobs(org_id, storage_keys: list[str]) -> None:
    """Remove purged files from object storage after the rows are gone.

    A failed delete leaves an orphaned blob, never a dangling row, so it is logged by key and the
    rest carry on.
    """
    storage = get_storage()
    for key in storage_keys:
        try:
            storage.delete(key)
        except Exception:
            logger.exception(
                "purge: storage delete failed", extra={"org_id": str(org_id), "key": key}
            )


@job_handler("purge", max_retries=2)
def run_purge(job) -> None:
    """Celery beat entry point: purge expired soft-deleted records for this organisation."""
    removed = purge_org_deleted(job.org_id, current_job_id=job.pk)
    export.remove_expired(job.org_id)
    total = sum(removed.values())
    job.set_progress(total, total, f"Purged {total} expired records")
