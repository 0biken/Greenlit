"""Creating an organisation for a customer and inviting its owner."""

import logging
import secrets
import uuid
from datetime import timedelta
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.core import audit
from apps.core.email import send_transactional_email
from apps.core.flags import MODULE_FLAGS
from apps.core.models import (
    Invitation,
    Organisation,
    OrgRegistry,
    Role,
    User,
)
from apps.core.services import RESERVED_SLUGS, SLUG_RE, ServiceError, hash_token, slugify_name
from apps.core.tenancy import org_scope
from apps.staff.models import OrgFeatureFlag
from apps.staff.services.organisations import get_organisation_summary

logger = logging.getLogger(__name__)


def _email_invitation(invitation_id: UUID, subject: str, body: str, email: str) -> None:
    """Send after the commit. The invitation stands if the provider is down: staff send it again.

    The log gets the ID and the kind of error only, never the error itself, because a provider's
    message can include the address.
    """
    try:
        send_transactional_email(subject, body, email)
    except Exception as exc:
        logger.error("Owner invitation %s was not emailed: %s", invitation_id, type(exc).__name__)


def _send_owner_invite_in_scope(
    actor: User, org: Organisation, email: str, *, record_email: bool
) -> Invitation:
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
        after={
            "role": Role.OWNER.value,
            **({"email": cleaned_email} if record_email else {}),
        },
    )
    link = f"{settings.FRONTEND_URL}/invite/{token}"
    subject = "You've been given access to the Greenlit beta"
    body = (
        f"You've been given access to Greenlit, and {org.name} is ready for your team.\n\n"
        "Open this link to create your account with this email address and set up your "
        f"organisation:\n{link}\n\n"
        f"The link works for {settings.INVITE_TTL_DAYS} days."
    )
    transaction.on_commit(lambda: _email_invitation(invitation.pk, subject, body, cleaned_email))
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
    record_email: bool = True,
) -> dict:
    """`record_email=False` keeps the owner's address out of the permanent audit logs."""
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
        raise ServiceError(f"Unknown features: {', '.join(sorted(unknown_flags))}")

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
            _send_owner_invite_in_scope(actor, org, owner_email, record_email=record_email)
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
            "enabled_flags": sorted(enabled_module_flags),
            **({"owner_email": owner_email.strip().lower()} if record_email else {}),
        },
    )
    summary = get_organisation_summary(org_id)
    assert summary is not None
    return summary


def send_owner_invite(
    actor: User, org_id: UUID, *, email: str, reason: str, record_email: bool = True
) -> None:
    if not OrgRegistry.objects.filter(organisation_id=org_id).exists():
        raise ServiceError("Organisation not found.", code="not_found")
    with org_scope(org_id, actor.pk):
        org = Organisation.objects.filter(pk=org_id).first()
        if org is None:
            raise ServiceError("Organisation not found.", code="not_found")
        invitation = _send_owner_invite_in_scope(actor, org, email, record_email=record_email)
    audit.record_staff(
        "staff.org.owner_invited",
        "core.organisation",
        org_id,
        actor=actor,
        reason=reason,
        target_org_id=org_id,
        after={
            "invitation_id": str(invitation.pk),
            **({"email": email.strip().lower()} if record_email else {}),
        },
    )
