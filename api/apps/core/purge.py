"""Nightly 30-day soft-delete purge job (M9-07, AP-18).

Tenant models soft-delete by setting `deleted_at`. After `PURGE_AFTER_DAYS` days, this job
permanently removes expired rows for one organisation inside its RLS scope, in leaf-to-parent
order so foreign-key constraints are respected. When an entire organisation is >30 days past
soft deletion, `purge_expired_organisation` clears all mutable and frozen tenant content,
deletes all uploaded `StoredFile` blobs from object storage, and tombstones the `Organisation`
while preserving append-only `AuditEvent` / `StaffAuditEvent` ledgers.
"""

import json
from datetime import datetime, timedelta

from django.db import connection, transaction
from django.utils import timezone

from apps.core.jobs import job_handler
from apps.core.models import Job, Organisation
from apps.files.models import StoredFile
from apps.files.storage import get_storage

PURGE_AFTER_DAYS = 30


def _purge_models():
    """Mutable tenant models ordered from leaf tables up to parents."""
    from apps.ai.models import AiCall, AiDraft, AiDroppedItem
    from apps.changes.models import ChangeRequest, ChangeTask
    from apps.core.models import Invitation, Project, ProjectCounter, ProjectMember
    from apps.defects.models import Defect
    from apps.inbox.models import Notification, Snooze
    from apps.plans.models import TestPlan
    from apps.requirements.models import Requirement, RequirementRevision
    from apps.runs.models import CaseResult, Evidence, EvidenceLink, Release, TestRun
    from apps.screens.models import Screen, ScreenIdea, UserFlow
    from apps.sources.models import SourceDocument, SourceExtraction, SourceScreenshot

    return (
        EvidenceLink,
        Evidence,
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
        Project,
        Invitation,
    )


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

    if org_expired:
        storage_keys = list(
            StoredFile.all_objects.filter(org_id=org_id).values_list("storage_key", flat=True)
        )
    else:
        storage_keys = list(
            StoredFile.all_objects.filter(org_id=org_id, deleted_at__lte=cutoff).values_list(
                "storage_key", flat=True
            )
        )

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
            for model in _purge_models():
                deleted_count, _ = model.all_objects.filter(
                    org_id=org_id, deleted_at__lte=cutoff
                ).delete()
                if deleted_count:
                    removed[model._meta.label] = deleted_count

    storage = get_storage()
    for key in storage_keys:
        storage.delete(key)

    return removed


@job_handler("purge", max_retries=2)
def run_purge(job) -> None:
    """Celery beat entry point: purge expired soft-deleted records for this organisation."""
    removed = purge_org_deleted(job.org_id, current_job_id=job.pk)
    total = sum(removed.values())
    job.set_progress(total, total, f"Purged {total} expired records")
