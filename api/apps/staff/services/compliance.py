"""The staff audit log, access review, CSV files and data-export tracking."""

import csv
import io
from datetime import timedelta
from uuid import UUID

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone

from apps.core import audit
from apps.core.email import send_transactional_email
from apps.core.mfa import user_has_mfa
from apps.core.models import (
    AuditEvent,
    Membership,
    MembershipStatus,
    Organisation,
    OrgRegistry,
    Role,
    StaffAuditEvent,
    User,
)
from apps.core.tenancy import org_scope, org_switcher
from apps.staff.policy import staff_roles_for
from apps.staff.services.organisations import list_organisations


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
            f"An organisation owner or admin can export every record and file, "
            f"with the audit log, at:\n{link}"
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


def get_compliance_summary() -> dict:
    now = timezone.now()
    cutoff = now - timedelta(days=30)
    deleted_orgs = list_organisations(org_status="deleted")
    inactive_users = User.objects.filter(is_active=False).count()
    deleted_accounts = User.objects.filter(email__endswith="@deleted.greenlit.invalid").count()

    recent_org_exports: list[dict] = []
    org_exports_30d = 0
    org_ids = list(OrgRegistry.objects.values_list("organisation_id", flat=True))
    with org_switcher() as enter:
        for oid in org_ids:
            enter(oid)
            events = AuditEvent.objects.filter(
                org_id=oid, action="organisation.exported", at__gte=cutoff
            )
            found = list(events.order_by("-at"))
            org = Organisation.all_objects.filter(pk=oid).first() if found else None
            if org is None:
                continue
            org_exports_30d += len(found)
            for ev in found[:5]:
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
