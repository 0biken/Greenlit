"""The platform overview, its alerts, and the log of backup drills."""

from datetime import timedelta
from decimal import Decimal
from math import ceil

from django.conf import settings
from django.db.models import Count, Max, Q
from django.utils import timezone

from apps.ai.usage import WARN_AT
from apps.core import audit
from apps.core.models import (
    Job,
    JobState,
    OrgRegistry,
    StaffAuditEvent,
    User,
)
from apps.core.ops_metrics import count_security_events_24h
from apps.core.tenancy import org_switcher
from apps.staff.models import BetaApplication, BetaStatus, OrgUsageRollup
from apps.staff.services.organisations import _org_in_scope, _org_summary_in_scope, _rollup_map


def get_platform_overview() -> dict:
    orgs: list[dict] = []
    dead_jobs = 0
    failed_jobs = 0
    last_purge_at = None
    rollups = _rollup_map()
    org_ids = list(OrgRegistry.objects.values_list("organisation_id", flat=True))
    with org_switcher() as enter:
        for org_id in org_ids:
            enter(org_id)
            org = _org_in_scope(org_id)
            if org is not None:
                orgs.append(_org_summary_in_scope(org, rollups.get(org.id)))
            found = Job.objects.filter(org_id=org_id).aggregate(
                dead=Count("id", filter=Q(state=JobState.DEAD)),
                failed=Count("id", filter=Q(state=JobState.FAILED)),
                purged=Max("finished_at", filter=Q(kind="purge", state=JobState.SUCCEEDED)),
            )
            dead_jobs += found["dead"]
            failed_jobs += found["failed"]
            if found["purged"] is not None:
                last_purge_at = max(last_purge_at or found["purged"], found["purged"])
    active_orgs = sum(1 for o in orgs if o["deleted_at"] is None and o["suspended_at"] is None)
    suspended_orgs = sum(
        1 for o in orgs if o["deleted_at"] is None and o["suspended_at"] is not None
    )
    deleted_orgs = sum(1 for o in orgs if o["deleted_at"] is not None)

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
                "title": "Blocked data access",
                "count": rls_errors_24h,
                "detail": (
                    "Code asked for data outside its organisation and was refused. "
                    "Check Sentry and the worker logs."
                ),
            }
        )
    if cross_org_404_probes_24h >= 10:
        operational_alerts.append(
            {
                "code": "cross_org_probing",
                "severity": "warn",
                "title": "Many requests for hidden records",
                "count": cross_org_404_probes_24h,
                "detail": (
                    "Someone tried to open other organisations in the past 24 hours, "
                    "and was refused."
                ),
            }
        )
    if login_lockouts_24h >= 10:
        operational_alerts.append(
            {
                "code": "login_lockouts",
                "severity": "warn",
                "title": "Many sign-in lockouts",
                "count": login_lockouts_24h,
                "detail": (
                    "Accounts were locked after repeated wrong passwords in the past 24 hours."
                ),
            }
        )
    if rollup_stale:
        operational_alerts.append(
            {
                "code": "rollup_stale",
                "severity": "warn",
                "title": "Usage totals are late",
                "count": 1,
                "detail": (
                    "The hourly usage_rollup job has not run. Check the scheduler and the worker."
                ),
            }
        )
    if dead_jobs > 0:
        operational_alerts.append(
            {
                "code": "dead_jobs",
                "severity": "warn",
                "title": "Background jobs failed",
                "count": dead_jobs,
                "detail": "Open Jobs to see why, and retry them.",
            }
        )
    if last_backup_restore_at is None or (now - last_backup_restore_at) > timedelta(days=30):
        operational_alerts.append(
            {
                "code": "backup_drill_due",
                "severity": "info" if last_backup_restore_at is None else "warn",
                "title": "Backup test overdue",
                "count": 1,
                "detail": (
                    "Restore a backup, check it, then record the test here. Do this every 30 days."
                ),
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
        "waiting_beta_applications": BetaApplication.objects.filter(
            status=BetaStatus.WAITING
        ).count(),
        "staff_actions_24h": staff_actions_24h,
        "cross_org_404_probes_24h": cross_org_404_probes_24h,
        "login_lockouts_24h": login_lockouts_24h,
        "rls_errors_24h": rls_errors_24h,
        "ai_cap_alerts": alerts,
        "operational_alerts": operational_alerts,
    }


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
