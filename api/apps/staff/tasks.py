"""Hourly AI & storage usage rollup across organisations (AP-07, M9-09)."""

from datetime import datetime
from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.utils import timezone

from apps.ai.models import AiCall, CallOutcome
from apps.ai.usage import warn_if_nearly_used
from apps.core.jobs import job_handler
from apps.core.models import OrgRegistry
from apps.core.tenancy import org_scope
from apps.files.models import StoredFile
from apps.files.services import COUNTED_STATES
from apps.staff.models import OrgUsageRollup


def _period_month(now: datetime) -> str:
    return f"{now:%Y-%m}"


def _period_start(now: datetime) -> datetime:
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def rollup_org_usage(org_id, now: datetime | None = None) -> OrgUsageRollup:
    """Aggregate monthly AI usage and active file bytes for one org inside its RLS scope."""
    now = now or timezone.now()
    month_str = _period_month(now)
    start = _period_start(now)

    with org_scope(org_id):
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
        storage_total = (
            StoredFile.objects.filter(org_id=org_id, state__in=COUNTED_STATES).aggregate(
                total=Sum("size_bytes")
            )["total"]
            or 0
        )
        warn_if_nearly_used(org_id, now)

    rollup, _ = OrgUsageRollup.objects.update_or_create(
        target_org_id=org_id,
        period_month=month_str,
        defaults={
            "tokens_in": ai_totals["tokens_in"] or 0,
            "tokens_out": ai_totals["tokens_out"] or 0,
            "cost_usd": ai_totals["cost_usd"] or Decimal("0"),
            "call_count": ai_totals["call_count"] or 0,
            "failed_count": ai_totals["failed_count"] or 0,
            "storage_bytes": storage_total,
        },
    )
    return rollup


def rollup_all_orgs(now: datetime | None = None) -> int:
    """Roll up usage across every registered organisation."""
    now = now or timezone.now()
    count = 0
    for org_id in OrgRegistry.objects.values_list("organisation_id", flat=True):
        rollup_org_usage(org_id, now=now)
        count += 1
    return count


@job_handler("usage_rollup", max_retries=2)
def run_usage_rollup(job) -> None:
    """Celery beat entry point: roll up AI & storage usage for one organisation."""
    rollup = rollup_org_usage(job.org_id)
    job.set_progress(1, 1, f"Rolled up {rollup.period_month}")
