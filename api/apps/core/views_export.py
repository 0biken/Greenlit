"""Organisation and user account data export endpoints (M9-08)."""

from allauth.usersessions.models import UserSession
from django.contrib.auth import logout
from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.changes.models import ChangeRequest
from apps.core.models import AuditEvent, Membership, Organisation, Project, ProjectMember
from apps.core.policy import Action, AuthenticatedOnly, requires
from apps.core.project_settings import project_settings
from apps.defects.models import Defect
from apps.requirements.models import Requirement
from apps.runs.models import Release


class ExportPayloadSerializer(serializers.Serializer):
    exported_at = serializers.DateTimeField()
    records = serializers.DictField()


@extend_schema(responses=ExportPayloadSerializer)
@api_view(["GET"])
@permission_classes([AuthenticatedOnly])
def export_me(request):
    """Download the signed-in user's own account data as JSON (M9-08)."""
    user = request.user
    memberships = list(Membership.objects.filter(user_id=user.pk).order_by("created_at"))
    orgs = {o.pk: o for o in Organisation.objects.filter(id__in=[m.org_id for m in memberships])}
    payload = {
        "exported_at": timezone.now().isoformat(),
        "records": {
            "user": {
                "id": str(user.pk),
                "email": user.email,
                "name": user.name,
                "time_zone": user.time_zone,
                "created_at": user.created_at.isoformat(),
            },
            "memberships": [
                {
                    "organisation": orgs[m.org_id].name,
                    "slug": orgs[m.org_id].slug,
                    "role": m.role,
                    "status": m.status,
                }
                for m in memberships
                if m.org_id in orgs
            ],
        },
    }
    response = Response(payload)
    response["Content-Disposition"] = 'attachment; filename="greenlit-account-export.json"'
    return response


@extend_schema(responses=ExportPayloadSerializer)
@api_view(["GET"])
@permission_classes(requires(Action.MANAGE_MEMBERS))
def export_organisation(request):
    """Download the current organisation's records and audit log as JSON (M9-08)."""
    org = request._request.org
    payload = {
        "exported_at": timezone.now().isoformat(),
        "records": {
            "organisation": {
                "id": str(org.pk),
                "name": org.name,
                "slug": org.slug,
                "created_at": org.created_at.isoformat(),
            },
            "members": [
                {
                    "email": m.user.email,
                    "name": m.user.name,
                    "role": m.role,
                    "status": m.status,
                }
                for m in Membership.objects.select_related("user").order_by("created_at")
            ],
            "projects": [
                {
                    "key": p.key,
                    "name": p.name,
                    "client_name": p.client_name,
                    "stage": project_settings(p)["stage"],
                }
                for p in Project.objects.order_by("key")
            ],
            "requirements": [
                {
                    "project": r.project.key,
                    "display_id": f"REQ-{r.display_no}",
                    "title": r.title,
                    "priority": r.priority,
                    "review_state": r.review_state,
                }
                for r in Requirement.objects.select_related("project").order_by("display_no")
            ],
            "defects": [
                {
                    "project": d.project.key,
                    "display_id": f"BUG-{d.display_no}",
                    "title": d.title,
                    "severity": d.severity,
                    "tracker_status": d.tracker_status,
                    "qa_status": d.qa_status,
                    "created_at": d.created_at.isoformat(),
                }
                for d in Defect.objects.select_related("project").order_by("display_no")
            ],
            "releases": [
                {
                    "project": rel.project.key,
                    "name": rel.name,
                    "state": rel.state,
                    "deadline": rel.target_date.isoformat() if rel.target_date else None,
                }
                for rel in Release.objects.select_related("project").order_by("-created_at")
            ],
            "changes": [
                {
                    "project": cr.project.key,
                    "display_id": f"CR-{cr.display_no}",
                    "title": cr.title,
                    "state": cr.state,
                }
                for cr in ChangeRequest.objects.select_related("project").order_by("display_no")
            ],
            "audit_log": [
                {
                    "at": ev.at.isoformat(),
                    "action": ev.action,
                    "target_type": ev.target_type,
                    "target_id": str(ev.target_id) if ev.target_id else None,
                }
                for ev in AuditEvent.objects.filter(org_id=org.pk).order_by("-at")[:500]
            ],
        },
    }
    response = Response(payload)
    response["Content-Disposition"] = f'attachment; filename="greenlit-{org.slug}-export.json"'
    return response


@extend_schema(request=None, responses={204: None})
@api_view(["POST"])
@permission_classes([AuthenticatedOnly])
def delete_me(request):
    """Self-serve account deletion (M9-08): end sessions, scrub PII, soft-delete memberships."""
    user = request.user
    now = timezone.now()
    with transaction.atomic():
        for session in UserSession.objects.filter(user=user):
            session.end()
        Membership.objects.filter(user_id=user.pk).update(deleted_at=now)
        ProjectMember.objects.filter(user_id=user.pk).update(deleted_at=now)
        user.is_active = False
        user.email = f"deleted-{user.pk}@deleted.greenlit.invalid"
        user.name = ""
        user.email_delivery_blocked_address = ""
        user.set_unusable_password()
        user.save(
            update_fields=[
                "is_active",
                "email",
                "name",
                "email_delivery_blocked_address",
                "password",
                "updated_at",
            ]
        )
    logout(request._request)
    return Response(status=204)
