"""Organisations as staff see them: the list, one summary, and this month's usage."""

from decimal import Decimal
from uuid import UUID

from django.conf import settings
from django.db.models import Count, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.ai.models import AiCall, CallOutcome
from apps.core.models import (
    Membership,
    MembershipStatus,
    Organisation,
    OrgRegistry,
    Project,
)
from apps.core.purge import PURGE_AFTER_DAYS
from apps.core.tenancy import org_scope, org_switcher
from apps.files.models import StoredFile
from apps.files.services import COUNTED_STATES
from apps.staff.models import OrgUsageRollup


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


def _count_in_org(rows) -> Coalesce:
    """The number of `rows` in the outer query's organisation, as a subquery."""
    per_org = rows.filter(org_id=OuterRef("pk")).order_by().values("org_id")
    return Coalesce(Subquery(per_org.annotate(n=Count("pk")).values("n")), 0)


def _org_in_scope(org_id: UUID) -> Organisation | None:
    """The organisation in scope, deleted or not, with its counts: one query for all three."""
    members = Membership.objects.filter(status=MembershipStatus.ACTIVE)
    return (
        Organisation.all_objects.filter(pk=org_id)
        .annotate(
            member_count=_count_in_org(members),
            project_count=_count_in_org(Project.objects.all()),
        )
        .first()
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
        "member_count": org.member_count,  # type: ignore[attr-defined]
        "project_count": org.project_count,  # type: ignore[attr-defined]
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
    org_ids = list(OrgRegistry.objects.values_list("organisation_id", flat=True))
    with org_switcher() as enter:
        for org_id in org_ids:
            enter(org_id)
            org = _org_in_scope(org_id)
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
        org = _org_in_scope(org_id)
        if org is None:
            return None
        return _org_summary_in_scope(org, rollups.get(org.id))
