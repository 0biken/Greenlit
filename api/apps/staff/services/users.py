"""People across organisations: finding them, and support actions on their accounts."""

from uuid import UUID

from allauth.usersessions.models import UserSession
from django.db.models import Q

from apps.core import audit
from apps.core.mfa import user_has_mfa
from apps.core.models import (
    Membership,
    Organisation,
    OrgRegistry,
    User,
)
from apps.core.services import ServiceError
from apps.core.tenancy import org_switcher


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

    memberships_by_user: dict[UUID, list[dict]] = {u.id: [] for u in users}
    user_ids = [u.id for u in users]
    org_ids = list(OrgRegistry.objects.values_list("organisation_id", flat=True))
    with org_switcher() as enter:
        for oid in org_ids:
            enter(oid)
            found = list(Membership.objects.filter(org_id=oid, user_id__in=user_ids))
            org = Organisation.all_objects.filter(pk=oid).first() if found else None
            if org is None:
                continue
            for m in found:
                memberships_by_user[m.user_id].append(
                    {
                        "org_id": oid,
                        "org_slug": org.slug,
                        "org_name": org.name,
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
