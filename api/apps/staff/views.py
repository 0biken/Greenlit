"""DRF views for `/api/staff/*` (AP-09 to AP-11)."""

from uuid import UUID

from django.http import HttpResponse
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.core.models import JobState, User
from apps.core.services import ServiceError
from apps.staff import services
from apps.staff.models import BetaStatus
from apps.staff.policy import StaffAction, requires_staff, staff_can
from apps.staff.serializers import (
    ReasonSerializer,
    StaffAccessReviewRowSerializer,
    StaffAiControlsSerializer,
    StaffAiControlsUpdateSerializer,
    StaffAiCreditGrantSerializer,
    StaffAuditEventSerializer,
    StaffBetaAcceptSerializer,
    StaffBetaApplicationListSerializer,
    StaffBetaApplicationSerializer,
    StaffComplianceSummarySerializer,
    StaffExportNotifiedSerializer,
    StaffJobRerunSerializer,
    StaffJobSerializer,
    StaffOrgCreateSerializer,
    StaffOrgFlagsSerializer,
    StaffOrgFlagsUpdateSerializer,
    StaffOrgLifecycleConfirmSerializer,
    StaffOrgSummarySerializer,
    StaffOrgUpdateSerializer,
    StaffOverviewSerializer,
    StaffOwnerInviteSerializer,
    StaffUserSerializer,
    StaffUserUpdateSerializer,
)


def _error_response(exc: ServiceError) -> Response:
    code = exc.code
    http_status: int = status.HTTP_400_BAD_REQUEST
    if code in (
        "slug_taken",
        "not_rerunnable",
        "already_deleted",
        "not_deleted",
        "purge_window_expired",
        "already_decided",
        "not_declined",
        "not_accepted",
        "owner_joined",
    ):
        http_status = status.HTTP_409_CONFLICT
    elif code == "forbidden":
        http_status = status.HTTP_403_FORBIDDEN
    elif code == "not_found":
        http_status = status.HTTP_404_NOT_FOUND
    return Response({"detail": exc.message, "code": code}, status=http_status)


def _parse_uuid_param(raw: str | None) -> UUID | None:
    if not raw or not raw.strip():
        return None
    try:
        return UUID(raw.strip())
    except ValueError:
        return None


@extend_schema(responses=StaffOverviewSerializer)
@api_view(["GET"])
@permission_classes(requires_staff(StaffAction.VIEW_OVERVIEW))
def overview(request):
    """Platform-wide KPIs and alerts across organisations."""
    return Response(StaffOverviewSerializer(services.get_platform_overview()).data)


@extend_schema(
    methods=["GET"],
    parameters=[
        OpenApiParameter("q", str, required=False),
        OpenApiParameter("plan_tier", str, required=False),
        OpenApiParameter("status", str, enum=["active", "suspended", "deleted"], required=False),
    ],
    responses=StaffOrgSummarySerializer(many=True),
)
@extend_schema(
    methods=["POST"],
    request=StaffOrgCreateSerializer,
    responses={201: StaffOrgSummarySerializer},
)
@api_view(["GET", "POST"])
@permission_classes(
    requires_staff({"GET": StaffAction.VIEW_OVERVIEW, "POST": StaffAction.MANAGE_ORGS})
)
def orgs(request):
    """List organisations or onboard a new beta partner organisation."""
    if request.method == "GET":
        rows = services.list_organisations(
            search=request.query_params.get("q", ""),
            plan_tier=request.query_params.get("plan_tier", ""),
            org_status=request.query_params.get("status", ""),
        )
        return Response(StaffOrgSummarySerializer(rows, many=True).data)

    body = StaffOrgCreateSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data
    try:
        created = services.onboard_beta_org(
            request.user,
            name=data["name"],
            slug=data.get("slug") or None,
            plan_tier=data["plan_tier"],
            ai_allowance=data["ai_allowance"],
            owner_email=data["owner_email"],
            enabled_module_flags=data["enabled_flags"],
            reason=data["reason"],
        )
    except ServiceError as exc:
        return _error_response(exc)
    return Response(StaffOrgSummarySerializer(created).data, status=status.HTTP_201_CREATED)


@extend_schema(methods=["GET"], responses=StaffOrgSummarySerializer)
@extend_schema(
    methods=["PATCH"],
    request=StaffOrgUpdateSerializer,
    responses=StaffOrgSummarySerializer,
)
@api_view(["GET", "PATCH"])
@permission_classes(
    requires_staff({"GET": StaffAction.VIEW_OVERVIEW, "PATCH": StaffAction.VIEW_OVERVIEW})
)
def org_detail(request, org_id: UUID):
    """Organisation detail and lifecycle/quota updates."""
    if request.method == "GET":
        summary = services.get_organisation_summary(org_id)
        if summary is None:
            raise NotFound()
        return Response(StaffOrgSummarySerializer(summary).data)

    body = StaffOrgUpdateSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data

    # Enforce granular ops vs billing permissions on specific fields (AP-21).
    billing_fields = {"plan_tier", "storage_limit_bytes", "is_comped"}
    touched_billing = any(f in data for f in billing_fields)
    touched_allowance = "ai_allowance" in data
    touched_lifecycle = "suspended" in data
    if touched_lifecycle and not staff_can(request.user, StaffAction.MANAGE_ORGS):
        raise PermissionDenied()
    if touched_billing and not staff_can(request.user, StaffAction.MANAGE_BILLING):
        raise PermissionDenied()
    if touched_allowance and not (
        staff_can(request.user, StaffAction.MANAGE_BILLING)
        or staff_can(request.user, StaffAction.MANAGE_AI)
    ):
        raise PermissionDenied()
    if (
        not touched_billing
        and not touched_allowance
        and not touched_lifecycle
        and not staff_can(request.user, StaffAction.MANAGE_ORGS)
    ):
        raise PermissionDenied()

    changes = {k: v for k, v in data.items() if k not in ("reason", "confirm_slug")}
    try:
        updated = services.update_org_controls(
            request.user,
            org_id,
            reason=data["reason"],
            confirm_slug=data.get("confirm_slug", ""),
            **changes,
        )
    except ServiceError as exc:
        return _error_response(exc)
    if updated is None:
        raise NotFound()
    return Response(StaffOrgSummarySerializer(updated).data)


@extend_schema(request=StaffOwnerInviteSerializer, responses={204: None})
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def org_owner_invite(request, org_id: UUID):
    """Send an initial/replacement owner invitation for an organisation."""
    body = StaffOwnerInviteSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        services.send_owner_invite(
            request.user,
            org_id,
            email=body.validated_data["email"],
            reason=body.validated_data["reason"],
        )
    except ServiceError as exc:
        return _error_response(exc)
    return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(
    parameters=[OpenApiParameter("status", str, enum=BetaStatus.values, required=False)],
    responses=StaffBetaApplicationListSerializer,
)
@api_view(["GET"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def beta_applications(request):
    """Requests to join the beta with one status (waiting unless asked), and a count of each."""
    wanted = request.query_params.get("status") or BetaStatus.WAITING.value
    if wanted not in BetaStatus.values:
        raise ValidationError({"status": "Choose waiting, accepted or declined."})
    return Response(
        StaffBetaApplicationListSerializer(services.list_beta_applications(wanted)).data
    )


@extend_schema(request=StaffBetaAcceptSerializer, responses=StaffBetaApplicationSerializer)
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def beta_application_accept(request, application_id: UUID):
    """Create the applicant's organisation and email them the owner invitation."""
    body = StaffBetaAcceptSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data
    try:
        accepted = services.accept_beta_application(
            request.user,
            application_id,
            name=data["name"],
            slug=data.get("slug") or None,
            plan_tier=data["plan_tier"],
            ai_allowance=data["ai_allowance"],
            enabled_module_flags=data["enabled_flags"],
            reason=data["reason"],
        )
    except ServiceError as exc:
        return _error_response(exc)
    return Response(StaffBetaApplicationSerializer(accepted).data)


@extend_schema(request=ReasonSerializer, responses=StaffBetaApplicationSerializer)
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def beta_application_decline(request, application_id: UUID):
    """Turn a request down. Nothing is sent to the applicant."""
    body = ReasonSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        declined = services.decline_beta_application(
            request.user, application_id, reason=body.validated_data["reason"]
        )
    except ServiceError as exc:
        return _error_response(exc)
    return Response(StaffBetaApplicationSerializer(declined).data)


@extend_schema(request=ReasonSerializer, responses=StaffBetaApplicationSerializer)
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def beta_application_reopen(request, application_id: UUID):
    """Undo a decline: the request goes back to waiting."""
    body = ReasonSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        reopened = services.reopen_beta_application(
            request.user, application_id, reason=body.validated_data["reason"]
        )
    except ServiceError as exc:
        return _error_response(exc)
    return Response(StaffBetaApplicationSerializer(reopened).data)


@extend_schema(request=ReasonSerializer, responses={204: None})
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def beta_application_resend_invite(request, application_id: UUID):
    """Email the accepted applicant a new owner invitation, replacing the earlier one."""
    body = ReasonSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        services.resend_beta_invite(
            request.user, application_id, reason=body.validated_data["reason"]
        )
    except ServiceError as exc:
        return _error_response(exc)
    return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(methods=["GET"], responses=StaffAiControlsSerializer)
@extend_schema(
    methods=["PATCH"],
    request=StaffAiControlsUpdateSerializer,
    responses=StaffAiControlsSerializer,
)
@api_view(["GET", "PATCH"])
@permission_classes(
    requires_staff({"GET": StaffAction.VIEW_OVERVIEW, "PATCH": StaffAction.MANAGE_AI})
)
def org_ai_controls(request, org_id: UUID):
    """Per-feature AI usage and kill-switch / allowance controls for an organisation."""
    if request.method == "GET":
        controls = services.get_org_ai_controls(org_id)
        if controls is None:
            raise NotFound()
        return Response(StaffAiControlsSerializer(controls).data)

    body = StaffAiControlsUpdateSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data
    updated = services.update_org_ai_controls(
        request.user,
        org_id,
        reason=data["reason"],
        ai_enabled=data.get("ai_enabled"),
        ai_allowance=data.get("ai_allowance"),
    )
    if updated is None:
        raise NotFound()
    return Response(StaffAiControlsSerializer(updated).data)


@extend_schema(methods=["GET"], responses=StaffOrgFlagsSerializer)
@extend_schema(
    methods=["PUT"],
    request=StaffOrgFlagsUpdateSerializer,
    responses=StaffOrgFlagsSerializer,
)
@api_view(["GET", "PUT"])
@permission_classes(
    requires_staff({"GET": StaffAction.VIEW_OVERVIEW, "PUT": StaffAction.MANAGE_FLAGS})
)
def org_flags(request, org_id: UUID):
    """View or set per-organisation feature flag overrides."""
    if request.method == "GET":
        data = services.get_org_flags(org_id)
        if data is None:
            raise NotFound()
        return Response(StaffOrgFlagsSerializer(data).data)

    body = StaffOrgFlagsUpdateSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        updated = services.update_org_flags(
            request.user,
            org_id,
            overrides=body.validated_data["overrides"],
            reason=body.validated_data["reason"],
        )
    except ServiceError as exc:
        return _error_response(exc)
    if updated is None:
        raise NotFound()
    return Response(StaffOrgFlagsSerializer(updated).data)


@extend_schema(
    parameters=[
        OpenApiParameter("state", str, enum=JobState.values, required=False),
        OpenApiParameter("kind", str, required=False),
        OpenApiParameter("org_id", str, required=False),
    ],
    responses=StaffJobSerializer(many=True),
)
@api_view(["GET"])
@permission_classes(requires_staff(StaffAction.VIEW_OVERVIEW))
def jobs_list(request):
    """Cross-organisation background jobs monitor."""
    try:
        rows = services.list_cross_org_jobs(
            state=request.query_params.get("state", ""),
            kind=request.query_params.get("kind", ""),
            org_id=_parse_uuid_param(request.query_params.get("org_id")),
        )
    except ServiceError as exc:
        return _error_response(exc)
    return Response(StaffJobSerializer(rows, many=True).data)


@extend_schema(request=StaffJobRerunSerializer, responses={202: StaffJobSerializer})
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_JOBS))
def job_rerun(request, job_id: UUID):
    """Re-queue a failed or dead job inside its organisation's RLS scope."""
    body = StaffJobRerunSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        updated = services.rerun_staff_job(
            request.user,
            job_id,
            org_id=body.validated_data["org_id"],
            reason=body.validated_data["reason"],
        )
    except ServiceError as exc:
        return _error_response(exc)
    if updated is None:
        raise NotFound()
    return Response(StaffJobSerializer(updated).data, status=status.HTTP_202_ACCEPTED)


@extend_schema(
    parameters=[
        OpenApiParameter("q", str, required=False),
        OpenApiParameter("blocked", bool, required=False),
    ],
    responses=StaffUserSerializer(many=True),
)
@api_view(["GET"])
@permission_classes(requires_staff(StaffAction.VIEW_OVERVIEW))
def users_list(request):
    """Global user directory with TOTP, membership, and email bounce metadata."""
    blocked_only = request.query_params.get("blocked", "").lower() in ("1", "true")
    rows = services.list_global_users(
        search=request.query_params.get("q", ""),
        blocked_only=blocked_only,
    )
    return Response(StaffUserSerializer(rows, many=True).data)


@extend_schema(request=StaffUserUpdateSerializer, responses=StaffUserSerializer)
@api_view(["PATCH"])
@permission_classes(requires_staff(StaffAction.MANAGE_USERS))
def user_detail(request, user_id: UUID):
    """Activate or deactivate a global user account."""
    target = User.objects.filter(pk=user_id).first()
    if target is None:
        raise NotFound()
    body = StaffUserUpdateSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        updated = services.set_user_active(
            request.user,
            target,
            is_active=body.validated_data["is_active"],
            reason=body.validated_data["reason"],
        )
    except ServiceError as exc:
        return _error_response(exc)
    return Response(StaffUserSerializer(updated).data)


@extend_schema(request=ReasonSerializer, responses={204: None})
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_USERS))
def user_end_sessions(request, user_id: UUID):
    """Force sign-out all active sessions for a user."""
    target = User.objects.filter(pk=user_id).first()
    if target is None:
        raise NotFound()
    body = ReasonSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        services.end_user_sessions(request.user, target, reason=body.validated_data["reason"])
    except ServiceError as exc:
        return _error_response(exc)
    return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(request=ReasonSerializer, responses=StaffUserSerializer)
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_USERS))
def user_clear_bounce(request, user_id: UUID):
    """Clear an email delivery bounce block after verifying address/DNS resolution."""
    target = User.objects.filter(pk=user_id).first()
    if target is None:
        raise NotFound()
    body = ReasonSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    updated = services.clear_user_bounce(request.user, target, reason=body.validated_data["reason"])
    return Response(StaffUserSerializer(updated).data)


@extend_schema(
    parameters=[
        OpenApiParameter("q", str, required=False),
        OpenApiParameter("action", str, required=False),
        OpenApiParameter("target_org_id", str, required=False),
    ],
    responses=StaffAuditEventSerializer(many=True),
)
@api_view(["GET"])
@permission_classes(requires_staff(StaffAction.VIEW_AUDIT))
def audit_log(request):
    """Searchable immutable staff audit log."""
    rows = services.list_staff_audit_events(
        query=request.query_params.get("q", ""),
        action=request.query_params.get("action", ""),
        target_org_id=_parse_uuid_param(request.query_params.get("target_org_id")),
    )
    return Response(StaffAuditEventSerializer(rows, many=True).data)


@extend_schema(request=StaffOrgLifecycleConfirmSerializer, responses=StaffOrgSummarySerializer)
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def org_soft_delete(request, org_id: UUID):
    """Soft-delete an organisation (recoverable for 30 days before nightly purge)."""
    body = StaffOrgLifecycleConfirmSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        updated = services.soft_delete_org(
            request.user,
            org_id,
            confirm_slug=body.validated_data["confirm_slug"],
            reason=body.validated_data["reason"],
        )
    except ServiceError as exc:
        return _error_response(exc)
    if updated is None:
        raise NotFound()
    return Response(StaffOrgSummarySerializer(updated).data)


@extend_schema(request=StaffOrgLifecycleConfirmSerializer, responses=StaffOrgSummarySerializer)
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def org_restore(request, org_id: UUID):
    """Restore a soft-deleted organisation within its 30-day recovery window."""
    body = StaffOrgLifecycleConfirmSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    try:
        updated = services.restore_org(
            request.user,
            org_id,
            confirm_slug=body.validated_data["confirm_slug"],
            reason=body.validated_data["reason"],
        )
    except ServiceError as exc:
        return _error_response(exc)
    if updated is None:
        raise NotFound()
    return Response(StaffOrgSummarySerializer(updated).data)


@extend_schema(request=StaffAiCreditGrantSerializer, responses=StaffOrgSummarySerializer)
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_BILLING))
def org_grant_ai_credits(request, org_id: UUID):
    """Grant additional monthly AI credits to an organisation (billing/superadmin only)."""
    body = StaffAiCreditGrantSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    updated = services.grant_ai_credits(
        request.user,
        org_id,
        grant_credits=body.validated_data["grant_credits"],
        reason=body.validated_data["reason"],
    )
    if updated is None:
        raise NotFound()
    return Response(StaffOrgSummarySerializer(updated).data)


@extend_schema(request=ReasonSerializer, responses=StaffExportNotifiedSerializer)
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def org_notify_export(request, org_id: UUID):
    """Email organisation owners a self-serve export reminder (zero content to staff)."""
    body = ReasonSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    result = services.notify_org_export(request.user, org_id, reason=body.validated_data["reason"])
    if result is None:
        raise NotFound()
    return Response(StaffExportNotifiedSerializer(result).data)


@extend_schema(responses=StaffComplianceSummarySerializer)
@api_view(["GET"])
@permission_classes(requires_staff(StaffAction.VIEW_AUDIT))
def compliance_summary(request):
    """Soft-deleted org purge countdowns and recent compliance events."""
    return Response(StaffComplianceSummarySerializer(services.get_compliance_summary()).data)


@extend_schema(
    parameters=[
        OpenApiParameter("q", str, required=False),
        OpenApiParameter("action", str, required=False),
        OpenApiParameter("target_org_id", str, required=False),
    ],
    responses={(200, "text/csv"): bytes},
)
@api_view(["GET"])
@permission_classes(requires_staff(StaffAction.VIEW_AUDIT))
def audit_export_csv(request):
    """Export filtered staff audit events as CSV."""
    csv_body = services.render_staff_audit_csv(
        query=request.query_params.get("q", ""),
        action=request.query_params.get("action", ""),
        target_org_id=_parse_uuid_param(request.query_params.get("target_org_id")),
    )
    stamp = timezone.now().strftime("%Y-%m-%d")
    response = HttpResponse(csv_body, content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="greenlit-staff-audit-{stamp}.csv"'
    return response


@extend_schema(responses=StaffAccessReviewRowSerializer(many=True))
@api_view(["GET"])
@permission_classes(requires_staff(StaffAction.VIEW_AUDIT))
def access_review(request):
    """Quarterly staff access review listing roles, TOTP status, and 90-day activity."""
    rows = services.get_access_review_rows()
    return Response(StaffAccessReviewRowSerializer(rows, many=True).data)


@extend_schema(responses={(200, "text/csv"): bytes})
@api_view(["GET"])
@permission_classes(requires_staff(StaffAction.VIEW_AUDIT))
def access_review_export_csv(request):
    """Download quarterly staff access review as CSV."""
    csv_body = services.render_access_review_csv()
    stamp = timezone.now().strftime("%Y-%m-%d")
    response = HttpResponse(csv_body, content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="greenlit-access-review-{stamp}.csv"'
    return response


@extend_schema(request=ReasonSerializer, responses={201: StaffAuditEventSerializer})
@api_view(["POST"])
@permission_classes(requires_staff(StaffAction.MANAGE_ORGS))
def ops_backup_drill(request):
    """Record a verified PostgreSQL backup restore drill in StaffAuditEvent (AP-23)."""
    body = ReasonSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    event = services.record_backup_drill(request.user, reason=body.validated_data["reason"])
    return Response(StaffAuditEventSerializer(event).data, status=status.HTTP_201_CREATED)
