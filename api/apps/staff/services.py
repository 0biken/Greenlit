"""Business logic for internal Admin Portal operations (AP-09 to AP-11).

All tenant queries execute inside explicit `org_scope(org_id)` blocks using the
restricted `greenlit_app` role, and all mutations write to `StaffAuditEvent`.
"""

import csv
import io
import secrets
import uuid
from datetime import timedelta
from decimal import Decimal
from math import ceil
from uuid import UUID

from allauth.usersessions.models import UserSession
from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Max, Q, Sum
from django.utils import timezone

from apps.ai.models import AiCall, CallOutcome
from apps.ai.usage import WARN_AT
from apps.core import audit, jobs
from apps.core.email import send_transactional_email
from apps.core.flags import MODULE_FLAGS, deployment_flags, enabled_flags
from apps.core.mfa import user_has_mfa
from apps.core.models import (
    AuditEvent,
    Invitation,
    Job,
    JobState,
    Membership,
    MembershipStatus,
    Organisation,
    OrgRegistry,
    Project,
    Role,
    StaffAuditEvent,
    User,
)
from apps.core.ops_metrics import count_security_events_24h
from apps.core.purge import PURGE_AFTER_DAYS
from apps.core.services import RESERVED_SLUGS, SLUG_RE, ServiceError, hash_token, slugify_name
from apps.core.tenancy import org_scope
from apps.files.models import StoredFile
from apps.files.services import COUNTED_STATES
from apps.staff.models import OrgFeatureFlag, OrgUsageRollup
from apps.staff.policy import staff_roles_for


def _current_month() -> str:
    return f"{timezone.now():%Y-%m}"


def _month_start():
    now = timezone.now()
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def _rollup_map() -> dict[UUID, OrgUsageRollup]:
    month = _current_month()
    return {r.target_org_id: r for r in OrgUsageRollup.objects.filter(period_month=month)}


def _live_usage_for(org_id: UUID) -> tuple[int, int, Decimal, int, int, int]:
    """Fallback live aggregation inside `org_scope` if no hourly rollup exists yet."""
    start = _month_start()
    ai_totals = (
        AiCall.objects.filter(org_id=org_id, created_at__gte=start)
        .exclude(outcome=CallOutcome.REUSED)
        .aggregate(
            tokens_in=Sum("tokens_in"),
            tokens_out=Sum("tokens_out"),
            cost_usd=Sum("cost_usd"),
            call_count=Count("id"),
            failed_count=Count(
                "id",
                filter=Q(outcome__in=(CallOutcome.BAD_OUTPUT, CallOutcome.UNAVAILABLE)),
            ),
        )
    )
    storage_bytes = (
        StoredFile.objects.filter(org_id=org_id, state__in=COUNTED_STATES).aggregate(
            total=Sum("size_bytes")
        )["total"]
        or 0
    )
    return (
        int(ai_totals["tokens_in"] or 0),
        int(ai_totals["tokens_out"] or 0),
        ai_totals["cost_usd"] or Decimal("0"),
        int(ai_totals["call_count"] or 0),
        int(ai_totals["failed_count"] or 0),
        int(storage_bytes),
    )


def _org_summary_in_scope(org: Organisation, rollup: OrgUsageRollup | None) -> dict:
    if rollup is not None:
        tokens_in = rollup.tokens_in
        tokens_out = rollup.tokens_out
        cost_usd = rollup.cost_usd
        call_count = rollup.call_count
        failed_count = rollup.failed_count
        storage_bytes = rollup.storage_bytes
    else:
        tokens_in, tokens_out, cost_usd, call_count, failed_count, storage_bytes = _live_usage_for(
            org.id
        )

    member_count = Membership.objects.filter(org_id=org.id, status=MembershipStatus.ACTIVE).count()
    project_count = Project.objects.filter(org_id=org.id).count()
    effective_quota = (
        org.storage_limit_bytes
        if org.storage_limit_bytes is not None
        else settings.ORG_STORAGE_QUOTA_BYTES
    )
    days_until_purge: int | None = None
    if org.deleted_at is not None:
        elapsed_days = (timezone.now() - org.deleted_at).days
        days_until_purge = max(0, PURGE_AFTER_DAYS - elapsed_days)
    return {
        "id": org.id,
        "name": org.name,
        "slug": org.slug,
        "plan_tier": org.plan_tier,
        "ai_allowance": org.ai_allowance,
        "ai_enabled": org.ai_enabled,
        "storage_limit_bytes": org.storage_limit_bytes,
        "effective_storage_limit_bytes": effective_quota,
        "is_comped": org.is_comped,
        "suspended_at": org.suspended_at,
        "deleted_at": org.deleted_at,
        "days_until_purge": days_until_purge,
        "created_at": org.created_at,
        "member_count": member_count,
        "project_count": project_count,
        "mtd_cost_usd": cost_usd,
        "mtd_tokens_in": tokens_in,
        "mtd_tokens_out": tokens_out,
        "mtd_calls": call_count,
        "mtd_failed_calls": failed_count,
        "storage_bytes": storage_bytes,
    }


def list_organisations(
    *, search: str = "", plan_tier: str = "", org_status: str = ""
) -> list[dict]:
    rollups = _rollup_map()
    needle = search.strip().lower()
    rows: list[dict] = []
    for org_id in OrgRegistry.objects.values_list("organisation_id", flat=True):
        with org_scope(org_id):
            org = Organisation.all_objects.filter(pk=org_id).first()
            if org is None:
                continue
            if needle and needle not in org.name.lower() and needle not in org.slug.lower():
                continue
            if plan_tier and org.plan_tier != plan_tier:
                continue
            if org_status == "deleted" and org.deleted_at is None:
                continue
            if org_status == "suspended" and (
                org.suspended_at is None or org.deleted_at is not None
            ):
                continue
            if org_status == "active" and (
                org.suspended_at is not None or org.deleted_at is not None
            ):
                continue
            rows.append(_org_summary_in_scope(org, rollups.get(org.id)))
    rows.sort(key=lambda r: r["created_at"], reverse=True)
    return rows


def get_organisation_summary(org_id: UUID) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    rollups = _rollup_map()
    with org_scope(org_id):
        org = Organisation.all_objects.filter(pk=org_id).first()
        if org is None:
            return None
        return _org_summary_in_scope(org, rollups.get(org.id))


def get_platform_overview() -> dict:
    orgs = list_organisations()
    active_orgs = sum(1 for o in orgs if o["deleted_at"] is None and o["suspended_at"] is None)
    suspended_orgs = sum(
        1 for o in orgs if o["deleted_at"] is None and o["suspended_at"] is not None
    )
    deleted_orgs = sum(1 for o in orgs if o["deleted_at"] is not None)

    dead_jobs = 0
    failed_jobs = 0
    last_purge_at = None
    for org_id in OrgRegistry.objects.values_list("organisation_id", flat=True):
        with org_scope(org_id):
            dead_jobs += Job.objects.filter(org_id=org_id, state=JobState.DEAD).count()
            failed_jobs += Job.objects.filter(org_id=org_id, state=JobState.FAILED).count()
            purged = Job.objects.filter(
                org_id=org_id, kind="purge", state=JobState.SUCCEEDED
            ).aggregate(latest=Max("finished_at"))["latest"]
            if purged is not None and (last_purge_at is None or purged > last_purge_at):
                last_purge_at = purged

    now = timezone.now()
    last_rollup_at = OrgUsageRollup.objects.aggregate(latest=Max("updated_at"))["latest"]
    rollup_stale = bool(
        active_orgs > 0 and (last_rollup_at is None or (now - last_rollup_at) > timedelta(hours=2))
    )
    staff_actions_24h = StaffAuditEvent.objects.filter(at__gte=now - timedelta(hours=24)).count()
    last_backup_restore_at = StaffAuditEvent.objects.filter(
        action="staff.ops.backup_restore_verified"
    ).aggregate(latest=Max("at"))["latest"]
    cross_org_404_probes_24h = count_security_events_24h("cross_org_404", now=now)
    login_lockouts_24h = count_security_events_24h("login_lockout", now=now)
    rls_errors_24h = count_security_events_24h("rls_error", now=now)

    operational_alerts: list[dict] = []
    if rls_errors_24h > 0:
        operational_alerts.append(
            {
                "code": "rls_error",
                "severity": "critical",
                "title": "PostgreSQL RLS scope errors detected",
                "count": rls_errors_24h,
                "detail": "Inspect Sentry and worker logs for missing org_scope wrappers.",
            }
        )
    if cross_org_404_probes_24h >= 10:
        operational_alerts.append(
            {
                "code": "cross_org_probing",
                "severity": "warn",
                "title": "Elevated cross-organisation 404 lookups",
                "count": cross_org_404_probes_24h,
                "detail": "Multiple refused X-Org requests recorded in the past 24 hours.",
            }
        )
    if login_lockouts_24h >= 10:
        operational_alerts.append(
            {
                "code": "login_lockouts",
                "severity": "warn",
                "title": "Elevated sign-in lockout alerts",
                "count": login_lockouts_24h,
                "detail": "Repeated failed sign-in thresholds triggered in the past 24 hours.",
            }
        )
    if rollup_stale:
        operational_alerts.append(
            {
                "code": "rollup_stale",
                "severity": "warn",
                "title": "Hourly AI & storage rollup is stale",
                "count": 1,
                "detail": "Check Celery Beat and worker health for usage_rollup.",
            }
        )
    if dead_jobs > 0:
        operational_alerts.append(
            {
                "code": "dead_jobs",
                "severity": "warn",
                "title": "Dead background jobs awaiting triage",
                "count": dead_jobs,
                "detail": "Review and safely re-queue transient failures in /staff/jobs.",
            }
        )
    if last_backup_restore_at is None or (now - last_backup_restore_at) > timedelta(days=30):
        operational_alerts.append(
            {
                "code": "backup_drill_due",
                "severity": "info" if last_backup_restore_at is None else "warn",
                "title": "Backup restore verification overdue",
                "count": 1,
                "detail": "Log a PostgreSQL backup restore test in the past 30 days.",
            }
        )

    mtd_cost = sum((o["mtd_cost_usd"] for o in orgs), Decimal("0"))
    mtd_calls = sum(o["mtd_calls"] for o in orgs)

    alerts: list[dict] = []
    for o in orgs:
        if o["deleted_at"] is not None:
            continue
        allowance = o["ai_allowance"] or settings.AI_DEFAULT_ALLOWANCE
        if allowance <= 0:
            continue
        tokens = o["mtd_tokens_in"] + o["mtd_tokens_out"]
        used_credits = ceil(tokens / settings.AI_TOKENS_PER_CREDIT)
        if used_credits >= WARN_AT * allowance:
            alerts.append(
                {
                    "org_id": o["id"],
                    "slug": o["slug"],
                    "name": o["name"],
                    "used_credits": used_credits,
                    "allowance": allowance,
                    "pct_used": round((used_credits / allowance) * 100),
                }
            )
    alerts.sort(key=lambda a: a["pct_used"], reverse=True)

    return {
        "active_orgs": active_orgs,
        "suspended_orgs": suspended_orgs,
        "deleted_orgs": deleted_orgs,
        "total_users": User.objects.count(),
        "blocked_email_users": User.objects.exclude(email_delivery_blocked_address="").count(),
        "dead_jobs": dead_jobs,
        "failed_jobs": failed_jobs,
        "mtd_ai_cost_usd": mtd_cost,
        "mtd_ai_calls": mtd_calls,
        "last_rollup_at": last_rollup_at,
        "rollup_stale": rollup_stale,
        "last_purge_at": last_purge_at,
        "last_backup_restore_at": last_backup_restore_at,
        "staff_actions_24h": staff_actions_24h,
        "cross_org_404_probes_24h": cross_org_404_probes_24h,
        "login_lockouts_24h": login_lockouts_24h,
        "rls_errors_24h": rls_errors_24h,
        "ai_cap_alerts": alerts,
        "operational_alerts": operational_alerts,
    }


def _send_owner_invite_in_scope(actor: User, org: Organisation, email: str) -> Invitation:
    cleaned_email = email.strip().lower()
    token = secrets.token_urlsafe(32)
    Invitation.objects.filter(
        email=cleaned_email, accepted_at__isnull=True, revoked_at__isnull=True
    ).update(revoked_at=timezone.now())
    invitation = Invitation.objects.create(
        org_id=org.pk,
        email=cleaned_email,
        role=Role.OWNER,
        token_hash=hash_token(token),
        expires_at=timezone.now() + timedelta(days=settings.INVITE_TTL_DAYS),
        invited_by=actor,
    )
    audit.record(
        "member.invited",
        "invitation",
        invitation.pk,
        actor=actor,
        after={"email": cleaned_email, "role": Role.OWNER.value},
    )
    link = f"{settings.FRONTEND_URL}/invite/{token}"
    subject = f"You're invited to {org.name} on Greenlit"
    body = (
        f"Greenlit provisioned {org.name} for your team.\n\n"
        f"Accept the owner invitation: {link}\n\n"
        f"The link works for {settings.INVITE_TTL_DAYS} days."
    )
    transaction.on_commit(lambda: send_transactional_email(subject, body, cleaned_email))
    return invitation


def onboard_beta_org(
    actor: User,
    *,
    name: str,
    slug: str | None,
    plan_tier: str,
    ai_allowance: int,
    owner_email: str,
    enabled_module_flags: list[str],
    reason: str,
) -> dict:
    cleaned_name = name.strip()
    if not cleaned_name:
        raise ServiceError("Give the organisation a name.")
    explicit = bool(slug and slug.strip())
    candidate = slug.strip().lower() if explicit and slug else slugify_name(cleaned_name)
    if not SLUG_RE.match(candidate or "") or candidate in RESERVED_SLUGS:
        raise ServiceError(
            "Use 3 to 40 lowercase letters, numbers and hyphens for the address.",
            code="invalid_slug",
        )
    unknown_flags = set(enabled_module_flags) - set(MODULE_FLAGS)
    if unknown_flags:
        raise ServiceError(f"Unknown flags: {', '.join(sorted(unknown_flags))}")

    org_id = uuid.uuid4()
    try:
        with org_scope(org_id, actor.pk):
            org = Organisation.objects.create(
                id=org_id,
                name=cleaned_name,
                slug=candidate,
                plan_tier=plan_tier.strip() or "design_partner",
                ai_allowance=ai_allowance,
            )
            audit.record(
                "organisation.provisioned",
                "organisation",
                org_id,
                actor=actor,
                after={"name": cleaned_name, "slug": candidate, "plan_tier": org.plan_tier},
            )
            _send_owner_invite_in_scope(actor, org, owner_email)
    except IntegrityError as exc:
        raise ServiceError(
            "That organisation address is already taken.", code="slug_taken"
        ) from exc

    if enabled_module_flags:
        desired = set(enabled_module_flags)
        for flag in MODULE_FLAGS:
            OrgFeatureFlag.objects.update_or_create(
                target_org_id=org_id,
                flag=flag,
                defaults={"enabled": flag in desired, "updated_by": actor},
            )

    audit.record_staff(
        "staff.org.onboarded",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        after={
            "name": cleaned_name,
            "slug": candidate,
            "plan_tier": plan_tier,
            "ai_allowance": ai_allowance,
            "owner_email": owner_email.strip().lower(),
            "enabled_flags": sorted(enabled_module_flags),
        },
    )
    summary = get_organisation_summary(org_id)
    assert summary is not None
    return summary


def send_owner_invite(actor: User, org_id: UUID, *, email: str, reason: str) -> None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        raise ServiceError("Organisation not found.", code="not_found")
    with org_scope(org_id, actor.pk):
        org = Organisation.objects.filter(pk=org_id).first()
        if org is None:
            raise ServiceError("Organisation not found.", code="not_found")
        invitation = _send_owner_invite_in_scope(actor, org, email)
    audit.record_staff(
        "staff.org.owner_invited",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        after={"invitation_id": str(invitation.pk), "email": email.strip().lower()},
    )


def update_org_controls(
    actor: User, org_id: UUID, *, reason: str, confirm_slug: str = "", **changes
) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    with org_scope(org_id, actor.pk):
        org = Organisation.all_objects.filter(pk=org_id).first()
        if org is None:
            return None
        before = {
            "plan_tier": org.plan_tier,
            "ai_allowance": org.ai_allowance,
            "storage_limit_bytes": org.storage_limit_bytes,
            "is_comped": org.is_comped,
            "suspended_at": org.suspended_at.isoformat() if org.suspended_at else None,
        }
        update_fields: list[str] = []
        for field in ("plan_tier", "ai_allowance", "storage_limit_bytes", "is_comped"):
            if field in changes:
                setattr(org, field, changes[field])
                update_fields.append(field)
        if "suspended" in changes and changes["suspended"] != (org.suspended_at is not None):
            # Suspending or lifting a suspension needs the typed slug, like soft-delete (FR-AP-02).
            if (confirm_slug or "").strip().lower() != org.slug:
                raise ServiceError(
                    "Organisation slug confirmation did not match.", code="slug_mismatch"
                )
            org.suspended_at = timezone.now() if changes["suspended"] else None
            update_fields.append("suspended_at")
        if update_fields:
            org.save(update_fields=[*update_fields, "updated_at"])
        after = {
            "plan_tier": org.plan_tier,
            "ai_allowance": org.ai_allowance,
            "storage_limit_bytes": org.storage_limit_bytes,
            "is_comped": org.is_comped,
            "suspended_at": org.suspended_at.isoformat() if org.suspended_at else None,
        }
    audit.record_staff(
        "staff.org.updated",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        before=before,
        after=after,
    )
    return get_organisation_summary(org_id)


def get_org_ai_controls(org_id: UUID) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    start = _month_start()
    with org_scope(org_id):
        org = Organisation.all_objects.filter(pk=org_id).first()
        if org is None:
            return None
        rows = (
            AiCall.objects.filter(org_id=org_id, created_at__gte=start)
            .exclude(outcome=CallOutcome.REUSED)
            .values("feature")
            .annotate(
                calls=Count("id"),
                failed=Count(
                    "id",
                    filter=Q(outcome__in=(CallOutcome.BAD_OUTPUT, CallOutcome.UNAVAILABLE)),
                ),
                tokens_in=Sum("tokens_in"),
                tokens_out=Sum("tokens_out"),
                cost_usd=Sum("cost_usd"),
            )
            .order_by("-cost_usd", "feature")
        )
        by_feature = [
            {
                "feature": r["feature"],
                "calls": r["calls"] or 0,
                "failed": r["failed"] or 0,
                "tokens_in": r["tokens_in"] or 0,
                "tokens_out": r["tokens_out"] or 0,
                "cost_usd": r["cost_usd"] or Decimal("0"),
            }
            for r in rows
        ]
    total_tokens = sum(f["tokens_in"] + f["tokens_out"] for f in by_feature)
    total_cost = sum((f["cost_usd"] for f in by_feature), Decimal("0"))
    return {
        "org_id": org.id,
        "slug": org.slug,
        "name": org.name,
        "ai_enabled": org.ai_enabled,
        "ai_allowance": org.ai_allowance,
        "used_credits": ceil(total_tokens / settings.AI_TOKENS_PER_CREDIT),
        "mtd_cost_usd": total_cost,
        "by_feature": by_feature,
    }


def update_org_ai_controls(
    actor: User,
    org_id: UUID,
    *,
    reason: str,
    ai_enabled: bool | None = None,
    ai_allowance: int | None = None,
) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    with org_scope(org_id, actor.pk):
        org = Organisation.all_objects.filter(pk=org_id).first()
        if org is None:
            return None
        before = {"ai_enabled": org.ai_enabled, "ai_allowance": org.ai_allowance}
        update_fields: list[str] = []
        if ai_enabled is not None:
            org.ai_enabled = ai_enabled
            update_fields.append("ai_enabled")
        if ai_allowance is not None:
            org.ai_allowance = ai_allowance
            update_fields.append("ai_allowance")
        if update_fields:
            org.save(update_fields=[*update_fields, "updated_at"])
        after = {"ai_enabled": org.ai_enabled, "ai_allowance": org.ai_allowance}
    audit.record_staff(
        "staff.ai.controls_updated",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        before=before,
        after=after,
    )
    return get_org_ai_controls(org_id)


def get_org_flags(org_id: UUID) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    with org_scope(org_id):
        org = Organisation.all_objects.filter(pk=org_id).first()
        if org is None:
            return None
    overrides = {
        row.flag: row.enabled
        for row in OrgFeatureFlag.objects.filter(target_org_id=org_id)
        if row.flag in MODULE_FLAGS
    }
    return {
        "org_id": org.id,
        "slug": org.slug,
        "deployment_defaults": sorted(deployment_flags()),
        "overrides": overrides,
        "effective": sorted(enabled_flags(org_id=org_id)),
    }


def update_org_flags(
    actor: User, org_id: UUID, *, overrides: dict[str, bool | None], reason: str
) -> dict | None:
    unknown = set(overrides.keys()) - set(MODULE_FLAGS)
    if unknown:
        raise ServiceError(f"Unknown feature flags: {', '.join(sorted(unknown))}")
    current = get_org_flags(org_id)
    if current is None:
        return None
    before_overrides = dict(current["overrides"])
    for flag, value in overrides.items():
        if value is None:
            OrgFeatureFlag.objects.filter(target_org_id=org_id, flag=flag).delete()
        else:
            OrgFeatureFlag.objects.update_or_create(
                target_org_id=org_id,
                flag=flag,
                defaults={"enabled": value, "updated_by": actor},
            )
    updated = get_org_flags(org_id)
    assert updated is not None
    audit.record_staff(
        "staff.flags.updated",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        before=before_overrides,
        after=updated["overrides"],
    )
    return updated


def list_cross_org_jobs(
    *, state: str = "", kind: str = "", org_id: UUID | None = None, limit: int = 100
) -> list[dict]:
    if state and state not in JobState.values:
        raise ServiceError(f"Invalid job state: {state}")
    org_ids = (
        [org_id]
        if org_id is not None
        else list(OrgRegistry.objects.values_list("organisation_id", flat=True))
    )
    out: list[dict] = []
    for oid in org_ids:
        if not OrgRegistry.objects.filter(organisation_id=oid).exists():
            continue
        with org_scope(oid):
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


def list_global_users(
    *, search: str = "", blocked_only: bool = False, limit: int = 100
) -> list[dict]:
    qs = User.objects.all().order_by("-created_at")
    needle = search.strip()
    if needle:
        qs = qs.filter(Q(email__icontains=needle) | Q(name__icontains=needle))
    if blocked_only:
        qs = qs.exclude(email_delivery_blocked_address="")
    users = list(qs[:limit])
    if not users:
        return []

    org_lookup: dict[UUID, tuple[str, str]] = {}
    for oid in OrgRegistry.objects.values_list("organisation_id", flat=True):
        with org_scope(oid):
            org = Organisation.all_objects.filter(pk=oid).first()
            if org is not None:
                org_lookup[oid] = (org.slug, org.name)

    memberships_by_user: dict[UUID, list[dict]] = {u.id: [] for u in users}
    user_ids = [u.id for u in users]
    for oid, (slug, name) in org_lookup.items():
        with org_scope(oid):
            for m in Membership.objects.filter(org_id=oid, user_id__in=user_ids):
                memberships_by_user[m.user_id].append(
                    {
                        "org_id": oid,
                        "org_slug": slug,
                        "org_name": name,
                        "role": m.role,
                        "status": m.status,
                    }
                )

    return [
        {
            "id": u.id,
            "email": u.email,
            "name": u.name,
            "auth_provider": u.auth_provider,
            "is_active": u.is_active,
            "is_staff": u.is_staff,
            "is_superuser": u.is_superuser,
            "mfa_enabled": user_has_mfa(u),
            "email_delivery_blocked_address": u.email_delivery_blocked_address,
            "email_delivery_issue": u.email_delivery_issue,
            "email_delivery_issue_at": u.email_delivery_issue_at,
            "created_at": u.created_at,
            "memberships": memberships_by_user.get(u.id, []),
        }
        for u in users
    ]


def serialize_user_detail(u: User) -> dict:
    rows = list_global_users(search=u.email, limit=10)
    for r in rows:
        if r["id"] == u.id:
            return r
    return {
        "id": u.id,
        "email": u.email,
        "name": u.name,
        "auth_provider": u.auth_provider,
        "is_active": u.is_active,
        "is_staff": u.is_staff,
        "is_superuser": u.is_superuser,
        "mfa_enabled": user_has_mfa(u),
        "email_delivery_blocked_address": u.email_delivery_blocked_address,
        "email_delivery_issue": u.email_delivery_issue,
        "email_delivery_issue_at": u.email_delivery_issue_at,
        "created_at": u.created_at,
        "memberships": [],
    }


def _refuse_unless_superadmin_for_staff(actor: User, target: User) -> None:
    """Only a superadmin may lock out or sign out another operator (ops cannot lock out admins)."""
    if target.pk != actor.pk and target.is_staff and not actor.is_superuser:
        raise ServiceError("Only a superadmin can change another staff account.", code="forbidden")


def set_user_active(actor: User, target: User, *, is_active: bool, reason: str) -> dict:
    if target.pk == actor.pk and not is_active:
        raise ServiceError("You cannot deactivate your own staff account.")
    _refuse_unless_superadmin_for_staff(actor, target)
    before = {"is_active": target.is_active}
    target.is_active = is_active
    target.save(update_fields=["is_active", "updated_at"])
    if not is_active:
        for session in UserSession.objects.filter(user=target):
            session.end()
    audit.record_staff(
        "staff.user.active_changed",
        "core.user",
        target.pk,
        actor=actor,
        reason=reason,
        before=before,
        after={"is_active": target.is_active},
    )
    return serialize_user_detail(target)


def end_user_sessions(actor: User, target: User, *, reason: str) -> None:
    _refuse_unless_superadmin_for_staff(actor, target)
    ended = 0
    for session in UserSession.objects.filter(user=target):
        session.end()
        ended += 1
    audit.record_staff(
        "staff.user.sessions_ended",
        "core.user",
        target.pk,
        actor=actor,
        reason=reason,
        after={"ended_count": ended},
    )


def clear_user_bounce(actor: User, target: User, *, reason: str) -> dict:
    before = {
        "email_delivery_blocked_address": target.email_delivery_blocked_address,
        "email_delivery_issue": target.email_delivery_issue,
    }
    target.email_delivery_blocked_address = ""
    target.email_delivery_issue = ""
    target.email_delivery_issue_at = None
    target.save(
        update_fields=[
            "email_delivery_blocked_address",
            "email_delivery_issue",
            "email_delivery_issue_at",
            "updated_at",
        ]
    )
    audit.record_staff(
        "staff.user.bounce_cleared",
        "core.user",
        target.pk,
        actor=actor,
        reason=reason,
        before=before,
        after={"email_delivery_blocked_address": "", "email_delivery_issue": ""},
    )
    return serialize_user_detail(target)


def list_staff_audit_events(
    *, query: str = "", action: str = "", target_org_id: UUID | None = None, limit: int = 100
) -> list[dict]:
    qs = StaffAuditEvent.objects.select_related("actor").order_by("-at")
    if query.strip():
        needle = query.strip()
        qs = qs.filter(
            Q(action__icontains=needle)
            | Q(target_id__icontains=needle)
            | Q(reason__icontains=needle)
            | Q(actor__email__icontains=needle)
        )
    if action.strip():
        qs = qs.filter(action__icontains=action.strip())
    if target_org_id is not None:
        qs = qs.filter(target_org_id=target_org_id)
    return [
        {
            "id": ev.id,
            "actor_email": ev.actor.email if ev.actor else None,
            "action": ev.action,
            "target_type": ev.target_type,
            "target_id": ev.target_id,
            "target_org_id": ev.target_org_id,
            "reason": ev.reason,
            "before": ev.before,
            "after": ev.after,
            "at": ev.at,
        }
        for ev in qs[:limit]
    ]


def soft_delete_org(actor: User, org_id: UUID, *, confirm_slug: str, reason: str) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    with org_scope(org_id, actor.pk):
        org = Organisation.all_objects.filter(pk=org_id).first()
        if org is None:
            return None
        if confirm_slug.strip().lower() != org.slug:
            raise ServiceError(
                "Organisation slug confirmation did not match.", code="slug_mismatch"
            )
        if org.deleted_at is not None:
            raise ServiceError("Organisation is already soft-deleted.", code="already_deleted")
        now = timezone.now()
        org.deleted_at = now
        org.save(update_fields=["deleted_at", "updated_at"])
        audit.record(
            "organisation.soft_deleted",
            "organisation",
            org_id,
            actor=actor,
            after={"deleted_at": now.isoformat()},
        )
    audit.record_staff(
        "staff.org.soft_deleted",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        before={"deleted_at": None},
        after={"deleted_at": now.isoformat()},
    )
    return get_organisation_summary(org_id)


def restore_org(actor: User, org_id: UUID, *, confirm_slug: str, reason: str) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    with org_scope(org_id, actor.pk):
        org = Organisation.all_objects.filter(pk=org_id).first()
        if org is None:
            return None
        if confirm_slug.strip().lower() != org.slug:
            raise ServiceError(
                "Organisation slug confirmation did not match.", code="slug_mismatch"
            )
        if org.deleted_at is None:
            raise ServiceError("Organisation is not soft-deleted.", code="not_deleted")
        if (timezone.now() - org.deleted_at) > timedelta(days=PURGE_AFTER_DAYS):
            raise ServiceError(
                "The 30-day recovery window has expired.", code="purge_window_expired"
            )
        prev_deleted = org.deleted_at.isoformat()
        org.deleted_at = None
        org.save(update_fields=["deleted_at", "updated_at"])
        audit.record(
            "organisation.restored",
            "organisation",
            org_id,
            actor=actor,
            before={"deleted_at": prev_deleted},
            after={"deleted_at": None},
        )
    audit.record_staff(
        "staff.org.restored",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        before={"deleted_at": prev_deleted},
        after={"deleted_at": None},
    )
    return get_organisation_summary(org_id)


def grant_ai_credits(actor: User, org_id: UUID, *, grant_credits: int, reason: str) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    with org_scope(org_id, actor.pk):
        org = Organisation.all_objects.filter(pk=org_id).first()
        if org is None:
            return None
        before = {"ai_allowance": org.ai_allowance}
        base = org.ai_allowance or settings.AI_DEFAULT_ALLOWANCE
        org.ai_allowance = base + grant_credits
        org.save(update_fields=["ai_allowance", "updated_at"])
        after = {"ai_allowance": org.ai_allowance, "granted": grant_credits}
    audit.record_staff(
        "staff.ai.credits_granted",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        before=before,
        after=after,
    )
    return get_organisation_summary(org_id)


def notify_org_export(actor: User, org_id: UUID, *, reason: str) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    with org_scope(org_id, actor.pk):
        org = Organisation.objects.filter(pk=org_id).first()
        if org is None:
            return None
        owners = list(
            Membership.objects.filter(
                org_id=org_id, role=Role.OWNER, status=MembershipStatus.ACTIVE
            ).select_related("user")
        )
        link = f"{settings.FRONTEND_URL}/settings/members"
        subject = f"Greenlit: data export available for {org.name}"
        body = (
            f"Greenlit support logged a data export reminder for {org.name}.\n\n"
            f"An organisation owner can download the full JSON export and audit log at:\n{link}"
        )
        emails = [m.user.email for m in owners]

        def _send_all() -> None:
            for addr in emails:
                send_transactional_email(subject, body, addr)

        if emails:
            transaction.on_commit(_send_all)

    audit.record_staff(
        "staff.compliance.export_notified",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        after={"notified_owners": len(emails)},
    )
    return {"org_id": org_id, "notified_owners": len(emails)}


_FORMULA_STARTS = ("=", "+", "-", "@", "|", "\t", "\r", "\n")


def csv_safe(value: object) -> str:
    """Neutralise a cell a spreadsheet would run as a formula (also after leading spaces)."""
    text = "" if value is None else str(value)
    if text.startswith(_FORMULA_STARTS) or text.lstrip(" ").startswith(_FORMULA_STARTS):
        return f"'{text}"
    return text


def get_access_review_rows() -> list[dict]:
    cutoff = timezone.now() - timedelta(days=90)
    counts = dict(
        StaffAuditEvent.objects.filter(at__gte=cutoff, actor__isnull=False)
        .values("actor_id")
        .annotate(total=Count("id"))
        .values_list("actor_id", "total")
    )
    rows: list[dict] = []
    for u in User.objects.filter(is_staff=True).order_by("email"):
        rows.append(
            {
                "id": u.id,
                "email": u.email,
                "name": u.name,
                "is_active": u.is_active,
                "is_superuser": u.is_superuser,
                "staff_roles": staff_roles_for(u),
                "mfa_enabled": user_has_mfa(u),
                "last_login": u.last_login,
                "actions_90d": int(counts.get(u.id, 0)),
            }
        )
    return rows


def render_access_review_csv() -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "user_id",
            "email",
            "name",
            "is_active",
            "is_superuser",
            "staff_roles",
            "mfa_enabled",
            "last_login",
            "actions_90d",
        ]
    )
    for row in get_access_review_rows():
        writer.writerow(
            [
                csv_safe(row["id"]),
                csv_safe(row["email"]),
                csv_safe(row["name"]),
                csv_safe(row["is_active"]),
                csv_safe(row["is_superuser"]),
                csv_safe(";".join(row["staff_roles"])),
                csv_safe(row["mfa_enabled"]),
                csv_safe(row["last_login"].isoformat() if row["last_login"] else ""),
                csv_safe(row["actions_90d"]),
            ]
        )
    return buf.getvalue()


AUDIT_CSV_LIMIT = 1000


def render_staff_audit_csv(
    *, query: str = "", action: str = "", target_org_id: UUID | None = None
) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["id", "at", "actor_email", "action", "target_type", "target_id", "target_org_id", "reason"]
    )
    events = list_staff_audit_events(
        query=query, action=action, target_org_id=target_org_id, limit=AUDIT_CSV_LIMIT + 1
    )
    for ev in events[:AUDIT_CSV_LIMIT]:
        writer.writerow(
            [
                csv_safe(ev["id"]),
                csv_safe(ev["at"].isoformat()),
                csv_safe(ev["actor_email"] or ""),
                csv_safe(ev["action"]),
                csv_safe(ev["target_type"]),
                csv_safe(ev["target_id"]),
                csv_safe(ev["target_org_id"] or ""),
                csv_safe(ev["reason"]),
            ]
        )
    if len(events) > AUDIT_CSV_LIMIT:
        # Say so in the file, so a reviewer never mistakes a cut-off export for the whole log.
        writer.writerow(
            ["", "", "", "export.truncated", "", "", "", f"Only the newest {AUDIT_CSV_LIMIT} rows"]
        )
    return buf.getvalue()


def record_backup_drill(actor: User, *, reason: str) -> dict:
    ev = audit.record_staff(
        "staff.ops.backup_restore_verified",
        "platform.backup",
        "postgres",
        actor=actor,
        reason=reason,
        after={"verified": True},
    )
    return {
        "id": ev.id,
        "actor_email": actor.email,
        "action": ev.action,
        "target_type": ev.target_type,
        "target_id": ev.target_id,
        "target_org_id": ev.target_org_id,
        "reason": ev.reason,
        "before": ev.before,
        "after": ev.after,
        "at": ev.at,
    }


def get_compliance_summary() -> dict:
    now = timezone.now()
    cutoff = now - timedelta(days=30)
    deleted_orgs = list_organisations(org_status="deleted")
    inactive_users = User.objects.filter(is_active=False).count()
    deleted_accounts = User.objects.filter(email__endswith="@deleted.greenlit.invalid").count()

    recent_org_exports: list[dict] = []
    org_exports_30d = 0
    for oid in OrgRegistry.objects.values_list("organisation_id", flat=True):
        with org_scope(oid):
            org = Organisation.all_objects.filter(pk=oid).first()
            if org is None:
                continue
            qs = AuditEvent.objects.filter(
                org_id=oid, action="organisation.exported", at__gte=cutoff
            ).order_by("-at")
            org_exports_30d += qs.count()
            for ev in qs[:5]:
                recent_org_exports.append(
                    {
                        "org_id": org.id,
                        "org_slug": org.slug,
                        "org_name": org.name,
                        "exported_at": ev.at,
                    }
                )
    recent_org_exports.sort(key=lambda r: r["exported_at"], reverse=True)

    compliance_events = list_staff_audit_events(limit=100)
    filtered = [
        ev
        for ev in compliance_events
        if any(
            token in ev["action"]
            for token in (
                "soft_deleted",
                "restored",
                "compliance",
                "bounce",
                "active_changed",
                "backup_restore_verified",
            )
        )
    ][:50]
    return {
        "soft_deleted_orgs": deleted_orgs,
        "inactive_users": inactive_users,
        "deleted_accounts": deleted_accounts,
        "org_exports_30d": org_exports_30d,
        "recent_org_exports": recent_org_exports[:25],
        "recent_compliance_events": filtered,
    }
