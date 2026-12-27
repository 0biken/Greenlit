"""Deciding on beta applications: accept (creates the organisation), decline, undo, send again.

Every change locks the application first, so two people deciding at once cannot both succeed.
Neither audit log (staff or organisation) can be erased, so they get IDs only, never the
applicant's details.
"""

from uuid import UUID

from django.db import transaction
from django.db.models import Count
from django.utils import timezone

from apps.core import audit
from apps.core.models import User
from apps.core.services import ServiceError
from apps.staff.models import BetaApplication, BetaStatus
from apps.staff.services.onboarding import onboard_beta_org, send_owner_invite
from apps.staff.services.organisations import get_organisation_summary, list_organisations

LIST_LIMIT = 200


def _row(application: BetaApplication, org: dict | None) -> dict:
    return {
        "id": application.pk,
        "name": application.name,
        "email": application.email,
        "company": application.company,
        "team_type": application.team_type,
        "note": application.note,
        "status": application.status,
        "created_at": application.created_at,
        "decided_at": application.decided_at,
        "decided_by_email": application.decided_by.email if application.decided_by else None,
        "organisation": org
        and {
            "id": org["id"],
            "name": org["name"],
            "slug": org["slug"],
            "owner_joined": org["member_count"] > 0,
            "deleted": org["deleted_at"] is not None,
        },
    }


def list_beta_applications(status: str) -> dict:
    """Waiting requests oldest first, decided ones by newest decision. `counts` has every total."""
    counted = dict(
        BetaApplication.objects.order_by().values_list("status").annotate(total=Count("pk"))
    )
    order = "created_at" if status == BetaStatus.WAITING else "-decided_at"
    rows = list(
        BetaApplication.objects.filter(status=status)
        .select_related("decided_by")
        .order_by(order, "pk")[:LIST_LIMIT]
    )
    orgs: dict[UUID, dict] = {}
    if any(row.target_org_id for row in rows):
        orgs = {org["id"]: org for org in list_organisations()}
    return {
        "counts": {choice: counted.get(choice, 0) for choice in BetaStatus.values},
        "results": [
            _row(row, orgs.get(row.target_org_id) if row.target_org_id else None) for row in rows
        ],
    }


def _locked(application_id: UUID) -> BetaApplication:
    application = BetaApplication.objects.select_for_update().filter(pk=application_id).first()
    if application is None:
        raise ServiceError("Beta request not found.", code="not_found")
    return application


def _locked_waiting(application_id: UUID) -> BetaApplication:
    application = _locked(application_id)
    if application.status != BetaStatus.WAITING:
        raise ServiceError("Someone has already decided on this request.", code="already_decided")
    return application


def _decide(
    application: BetaApplication, status: BetaStatus, actor: User | None, org_id: UUID | None = None
) -> None:
    application.status = status
    application.decided_by = actor
    application.decided_at = timezone.now() if actor else None
    application.target_org_id = org_id
    application.save(update_fields=["status", "decided_by", "decided_at", "target_org_id"])


def _record(
    action: str,
    application: BetaApplication,
    actor: User,
    reason: str,
    before: str,
) -> None:
    audit.record_staff(
        action,
        "staff.betaapplication",
        application.pk,
        actor=actor,
        reason=reason,
        target_org_id=application.target_org_id,
        before={"status": before},
        after={"status": str(application.status)},
    )


def accept_beta_application(
    actor: User,
    application_id: UUID,
    *,
    name: str,
    slug: str | None,
    plan_tier: str,
    ai_allowance: int,
    enabled_module_flags: list[str],
    reason: str,
) -> dict:
    """Create the organisation and invite the applicant, at the address they applied with."""
    with transaction.atomic():
        application = _locked_waiting(application_id)
        org = onboard_beta_org(
            actor,
            name=name,
            slug=slug,
            plan_tier=plan_tier,
            ai_allowance=ai_allowance,
            owner_email=application.email,
            enabled_module_flags=enabled_module_flags,
            reason=reason,
            record_email=False,
        )
        _decide(application, BetaStatus.ACCEPTED, actor, org["id"])
        _record("staff.beta.accepted", application, actor, reason, BetaStatus.WAITING.value)
    return _row(application, org)


def decline_beta_application(actor: User, application_id: UUID, *, reason: str) -> dict:
    """Nothing is sent to the applicant."""
    with transaction.atomic():
        application = _locked_waiting(application_id)
        _decide(application, BetaStatus.DECLINED, actor)
        _record("staff.beta.declined", application, actor, reason, BetaStatus.WAITING.value)
    return _row(application, None)


def _live_org(application: BetaApplication) -> dict | None:
    """The organisation an acceptance made, unless it was deleted or purged since."""
    org_id = application.target_org_id
    org = get_organisation_summary(org_id) if org_id else None
    return org if org and org["deleted_at"] is None else None


def reopen_beta_application(actor: User, application_id: UUID, *, reason: str) -> dict:
    """Undo a decline, or an acceptance whose organisation is gone.

    Applying again is ignored as a repeat, so this is the only way back in.
    """
    with transaction.atomic():
        application = _locked(application_id)
        before = application.status
        if before == BetaStatus.WAITING or _live_org(application):
            raise ServiceError(
                "Only a declined request, or one whose organisation was deleted, can go back "
                "to waiting.",
                code="not_declined",
            )
        _decide(application, BetaStatus.WAITING, None)
        _record("staff.beta.reopened", application, actor, reason, before)
    return _row(application, None)


def resend_beta_invite(actor: User, application_id: UUID, *, reason: str) -> None:
    """Email a new owner invitation. The earlier link stops working."""
    with transaction.atomic():
        application = _locked(application_id)
        if application.status != BetaStatus.ACCEPTED:
            raise ServiceError("Accept this request first.", code="not_accepted")
        org = _live_org(application)
        if org is None:
            raise ServiceError("That organisation no longer exists.", code="not_found")
        if org["member_count"] > 0:
            raise ServiceError("The owner has already joined.", code="owner_joined")
        send_owner_invite(
            actor, org["id"], email=application.email, reason=reason, record_email=False
        )
        _record("staff.beta.invite_resent", application, actor, reason, BetaStatus.ACCEPTED.value)
