"""Permission policy for internal Greenlit staff endpoints (AP-06)."""

from enum import StrEnum

from rest_framework.exceptions import NotFound
from rest_framework.permissions import BasePermission

from apps.core.mfa import MfaRequired, needs_staff_mfa

STAFF_GROUP_NAMES: tuple[str, ...] = ("ops", "billing", "readonly")


class StaffAction(StrEnum):
    VIEW_OVERVIEW = "view_overview"
    MANAGE_ORGS = "manage_orgs"
    MANAGE_AI = "manage_ai"
    MANAGE_FLAGS = "manage_flags"
    MANAGE_JOBS = "manage_jobs"
    MANAGE_USERS = "manage_users"
    VIEW_AUDIT = "view_audit"
    MANAGE_BILLING = "manage_billing"


GROUP_ACTIONS: dict[str, frozenset[StaffAction]] = {
    "readonly": frozenset({StaffAction.VIEW_OVERVIEW, StaffAction.VIEW_AUDIT}),
    "ops": frozenset(
        {
            StaffAction.VIEW_OVERVIEW,
            StaffAction.VIEW_AUDIT,
            StaffAction.MANAGE_ORGS,
            StaffAction.MANAGE_AI,
            StaffAction.MANAGE_FLAGS,
            StaffAction.MANAGE_JOBS,
            StaffAction.MANAGE_USERS,
        }
    ),
    "billing": frozenset(
        {
            StaffAction.VIEW_OVERVIEW,
            StaffAction.VIEW_AUDIT,
            StaffAction.MANAGE_AI,
            StaffAction.MANAGE_BILLING,
        }
    ),
}


def staff_roles_for(user) -> list[str]:
    """The active staff role names for `user` (`superadmin` plus any seeded staff groups)."""
    if not user or not user.is_authenticated or not user.is_active or not user.is_staff:
        return []
    roles: list[str] = []
    if user.is_superuser:
        roles.append("superadmin")
    groups = set(user.groups.filter(name__in=STAFF_GROUP_NAMES).values_list("name", flat=True))
    for name in STAFF_GROUP_NAMES:
        if name in groups:
            roles.append(name)
    return roles


def staff_can(user, action: StaffAction) -> bool:
    if not user or not user.is_authenticated or not user.is_active or not user.is_staff:
        return False
    if user.is_superuser:
        return True
    groups = user.groups.filter(name__in=STAFF_GROUP_NAMES).values_list("name", flat=True)
    return any(action in GROUP_ACTIONS.get(g, frozenset()) for g in groups)


class StaffAccess(BasePermission):
    """Base permission class for `/api/staff/*` endpoints."""


def requires_staff(action: StaffAction | dict[str, StaffAction]):
    """DRF permission factory for internal staff endpoints.

    Non-staff or anonymous callers receive 404 so staff routes stay invisible to tenants.
    Staff without TOTP receive 403 `mfa_required` when `ENFORCE_STAFF_MFA` is enabled.
    """
    actions = action if isinstance(action, dict) else {"*": action}

    class HasStaffPermission(StaffAccess):
        def has_permission(self, request, view) -> bool:
            user = getattr(request, "user", None)
            if not user or not user.is_authenticated or not user.is_active or not user.is_staff:
                raise NotFound()
            if needs_staff_mfa(user):
                raise MfaRequired()
            needed = actions.get(request.method) or actions.get("*")
            if needed is None:
                return False
            return staff_can(user, needed)

    HasStaffPermission.actions = actions  # type: ignore[attr-defined]
    return [HasStaffPermission]
