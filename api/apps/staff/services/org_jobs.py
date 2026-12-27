"""Background jobs across organisations."""

from uuid import UUID

from apps.core import audit, jobs
from apps.core.models import (
    Job,
    JobState,
    Organisation,
    OrgRegistry,
    User,
)
from apps.core.services import ServiceError
from apps.core.tenancy import org_scope, org_switcher


def list_cross_org_jobs(
    *, state: str = "", kind: str = "", org_id: UUID | None = None, limit: int = 100
) -> list[dict]:
    if state and state not in JobState.values:
        raise ServiceError(f"Invalid job state: {state}")
    registered = OrgRegistry.objects.all()
    if org_id is not None:
        registered = registered.filter(organisation_id=org_id)
    org_ids = list(registered.values_list("organisation_id", flat=True))
    out: list[dict] = []
    with org_switcher() as enter:
        for oid in org_ids:
            enter(oid)
            org = Organisation.all_objects.filter(pk=oid).first()
            if org is None:
                continue
            qs = Job.objects.filter(org_id=oid).order_by("-created_at")
            if state:
                qs = qs.filter(state=state)
            if kind:
                qs = qs.filter(kind__icontains=kind.strip())
            for job in qs[:limit]:
                out.append(
                    {
                        "id": job.id,
                        "org_id": oid,
                        "org_slug": org.slug,
                        "org_name": org.name,
                        "kind": job.kind,
                        "state": job.state,
                        "error": job.error,
                        "attempts": job.attempts,
                        "created_at": job.created_at,
                        "started_at": job.started_at,
                        "finished_at": job.finished_at,
                    }
                )
    out.sort(key=lambda r: r["created_at"], reverse=True)
    return out[:limit]


def rerun_staff_job(actor: User, job_id: UUID, *, org_id: UUID, reason: str) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    with org_scope(org_id, actor.pk):
        org = Organisation.all_objects.filter(pk=org_id).first()
        job = Job.objects.filter(pk=job_id, org_id=org_id).first()
        if org is None or job is None:
            return None
        previous = job.state
        if not jobs.rerun(job):
            raise ServiceError("Only a failed or dead job can be re-run.", code="not_rerunnable")
        job.refresh_from_db()
        result = {
            "id": job.id,
            "org_id": org_id,
            "org_slug": org.slug,
            "org_name": org.name,
            "kind": job.kind,
            "state": job.state,
            "error": job.error,
            "attempts": job.attempts,
            "created_at": job.created_at,
            "started_at": job.started_at,
            "finished_at": job.finished_at,
        }
    audit.record_staff(
        "staff.job.rerun",
        "core.job",
        job_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        before={"state": previous},
        after={"state": result["state"]},
    )
    return result
