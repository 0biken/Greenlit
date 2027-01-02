"""Changing one organisation: plan, suspension, AI allowance, flags, deletion and recovery."""

from datetime import timedelta
from decimal import Decimal
from math import ceil
from uuid import UUID

from django.conf import settings
from django.db.models import Count, Q, Sum
from django.utils import timezone

from apps.ai.models import AiCall, CallOutcome
from apps.core import audit
from apps.core.flags import MODULE_FLAGS, deployment_flags, enabled_flags
from apps.core.models import (
    Organisation,
    OrgRegistry,
    User,
)
from apps.core.purge import PURGE_AFTER_DAYS
from apps.core.services import ServiceError
from apps.core.tenancy import org_scope
from apps.staff.models import OrgFeatureFlag
from apps.staff.services.organisations import _month_start, get_organisation_summary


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
                    "What you typed does not match the organisation's address.",
                    code="slug_mismatch",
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
        raise ServiceError(f"Unknown features: {', '.join(sorted(unknown))}")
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


def soft_delete_org(actor: User, org_id: UUID, *, confirm_slug: str, reason: str) -> dict | None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        return None
    with org_scope(org_id, actor.pk):
        org = Organisation.all_objects.filter(pk=org_id).first()
        if org is None:
            return None
        if confirm_slug.strip().lower() != org.slug:
            raise ServiceError(
                "What you typed does not match the organisation's address.",
                code="slug_mismatch",
            )
        if org.deleted_at is not None:
            raise ServiceError("This organisation is already deleted.", code="already_deleted")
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
                "What you typed does not match the organisation's address.",
                code="slug_mismatch",
            )
        if org.deleted_at is None:
            raise ServiceError("This organisation is not deleted.", code="not_deleted")
        if (timezone.now() - org.deleted_at) > timedelta(days=PURGE_AFTER_DAYS):
            raise ServiceError(
                "It is more than 30 days since this was deleted, so it can no longer be restored.",
                code="purge_window_expired",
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
