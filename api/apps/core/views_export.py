"""Organisation and user account data export endpoints (M9-08)."""

from allauth.usersessions.models import UserSession
from django.contrib.auth import logout
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.core import audit, export, jobs, services
from apps.core.models import Membership, Organisation
from apps.core.policy import Action, AuthenticatedOnly, requires
from apps.core.tenancy import scoped
from apps.core.views_jobs import JobProgressSerializer


class ExportPayloadSerializer(serializers.Serializer):
    exported_at = serializers.DateTimeField()
    records = serializers.DictField()


@extend_schema(responses=ExportPayloadSerializer)
@api_view(["GET"])
@permission_classes([AuthenticatedOnly])
def export_me(request):
    """Download the signed-in user's own account data as JSON (M9-08)."""
    user = request.user
    # Outside any organisation, even if the request named one: these are all of their own.
    with scoped(user_id=user.pk):
        memberships = list(Membership.objects.filter(user_id=user.pk).order_by("created_at"))
        orgs = {
            o.pk: o for o in Organisation.objects.filter(id__in=[m.org_id for m in memberships])
        }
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


class OrgExportSerializer(serializers.Serializer):
    job = JobProgressSerializer(allow_null=True, help_text="The latest export, if there is one")
    url = serializers.CharField(allow_null=True, help_text="Where to download it, for 15 minutes")
    ready_at = serializers.DateTimeField(allow_null=True)
    expires_at = serializers.DateTimeField(allow_null=True)


@extend_schema(request=None, responses={200: OrgExportSerializer, 202: OrgExportSerializer})
@api_view(["GET", "POST"])
@permission_classes(requires(Action.MANAGE_MEMBERS))
def export_organisation(request):
    """The export of everything the organisation holds: its records, audit log and files (M9-08).
    POST: start preparing one. GET: the latest one, with a link once it is ready."""
    org = request._request.org
    if request.method == "POST":
        job, started = export.start(org, request.user)
        if started:
            audit.record("organisation.exported", "organisation", org.pk, actor=request.user)
    else:
        job = export.latest(org.pk)
    ready = export.ready(job)
    body = {
        "job": jobs.describe(job),
        "url": export.download_url(org, job) if ready else None,
        "ready_at": job.finished_at if ready else None,
        "expires_at": export.expires_at(job) if ready else None,
    }
    status = 202 if request.method == "POST" else 200
    return Response(OrgExportSerializer(body).data, status=status)


@extend_schema(request=None, responses={204: None})
@api_view(["POST"])
@permission_classes([AuthenticatedOnly])
def delete_me(request):
    """Self-serve account deletion (M9-08): end sessions, scrub PII, soft-delete memberships."""
    user = request.user
    try:
        services.delete_account(user)
    except services.ServiceError as error:
        raise ValidationError({"detail": error.message, "code": error.code}) from error
    for session in UserSession.objects.filter(user=user):
        session.end()
    logout(request._request)
    return Response(status=204)
