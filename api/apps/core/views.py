from zoneinfo import available_timezones

from allauth.usersessions.models import UserSession
from django.conf import settings
from django.contrib.auth import logout
from django.middleware.csrf import get_token
from drf_spectacular.utils import extend_schema
from drf_spectacular.views import SpectacularAPIView
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.response import Response

from apps.core.flags import enabled_flags
from apps.core.mfa import needs_staff_mfa, roles_requiring_mfa, user_has_mfa
from apps.core.models import Membership, Organisation
from apps.core.policy import Action, AuthenticatedOnly, Public, requires
from apps.core.tenancy import scoped
from apps.files import identity
from apps.staff.policy import staff_roles_for


class HealthSerializer(serializers.Serializer):
    status = serializers.CharField()


@extend_schema(responses=HealthSerializer)
@api_view(["GET"])
@authentication_classes([])
@permission_classes([Public])
def health(request):
    """Uptime check target (ARCH §8). No data access, so it works before org scope exists."""
    return Response(HealthSerializer({"status": "ok"}).data)


class FlagsSerializer(serializers.Serializer):
    enabled = serializers.ListField(child=serializers.CharField())


@extend_schema(responses=FlagsSerializer)
@api_view(["GET"])
@permission_classes([AuthenticatedOnly])
def flags(request):
    """Which modules are on in this deployment (and org overrides), so the app can hide the rest."""
    org = getattr(request._request, "org", None)
    return Response(
        FlagsSerializer({"enabled": sorted(enabled_flags(org_id=org.pk if org else None))}).data
    )


class OrganisationSummarySerializer(serializers.Serializer):
    id = serializers.UUIDField()
    slug = serializers.CharField()
    name = serializers.CharField()


class MembershipSummarySerializer(serializers.Serializer):
    organisation = OrganisationSummarySerializer()
    role = serializers.CharField()
    status = serializers.CharField()
    # True while this role must use two-step verification and the user has not set it up;
    # the organisation's endpoints answer 403 `mfa_required` until they do.
    needs_mfa = serializers.BooleanField()


class MeSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    email = serializers.EmailField()
    name = serializers.CharField()
    time_zone = serializers.CharField()
    mfa_enabled = serializers.BooleanField()
    is_staff = serializers.BooleanField()
    needs_staff_mfa = serializers.BooleanField()
    staff_roles = serializers.ListField(child=serializers.CharField())
    can_create_org = serializers.BooleanField()
    memberships = MembershipSummarySerializer(many=True)


class MeUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200, allow_blank=True, required=False)
    time_zone = serializers.CharField(max_length=64, required=False)

    def validate_time_zone(self, value: str) -> str:
        cleaned = value.strip()
        if cleaned not in available_timezones():
            raise serializers.ValidationError(
                "Choose a valid IANA time zone (for example UTC or Africa/Lagos)."
            )
        return cleaned


@extend_schema(methods=["GET"], responses=MeSerializer)
@extend_schema(methods=["PATCH"], request=MeUpdateSerializer, responses=MeSerializer)
@api_view(["GET", "PATCH"])
@permission_classes([AuthenticatedOnly])
def me(request):
    """The signed-in user and their own memberships. Works before an organisation is chosen."""
    if request.method == "PATCH":
        body = MeUpdateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        changed: list[str] = []
        if "name" in body.validated_data:
            request.user.name = body.validated_data["name"].strip()
            changed.append("name")
        if "time_zone" in body.validated_data:
            request.user.time_zone = body.validated_data["time_zone"]
            changed.append("time_zone")
        if changed:
            request.user.save(update_fields=[*changed, "updated_at"])

    # Outside any organisation, even if the request named one: these are all of their own.
    with scoped(user_id=request.user.pk):
        memberships = list(
            Membership.objects.filter(user_id=request.user.pk).order_by("created_at")
        )
        orgs = {
            o.pk: o for o in Organisation.objects.filter(id__in=[m.org_id for m in memberships])
        }
    has_mfa, must_use_mfa = user_has_mfa(request.user), roles_requiring_mfa()
    data = {
        "id": request.user.pk,
        "email": request.user.email,
        "name": request.user.name,
        "time_zone": request.user.time_zone,
        "mfa_enabled": has_mfa,
        "is_staff": bool(request.user.is_staff),
        "needs_staff_mfa": needs_staff_mfa(request.user),
        "staff_roles": staff_roles_for(request.user),
        "can_create_org": not settings.BETA_INVITE_ONLY,
        "memberships": [
            {
                "organisation": orgs[m.org_id],
                "role": m.role,
                "status": m.status,
                "needs_mfa": m.role in must_use_mfa and not has_mfa,
            }
            for m in memberships
            if m.org_id in orgs
        ],
    }
    return Response(MeSerializer(data).data)


class CurrentOrganisationSerializer(OrganisationSummarySerializer):
    role = serializers.CharField()
    logo_url = serializers.CharField(allow_null=True, help_text="A link valid for 15 minutes")
    photo_url = serializers.CharField(allow_null=True, help_text="The caller's own photo here")


@extend_schema(responses=CurrentOrganisationSerializer)
@api_view(["GET"])
@permission_classes(requires(Action.VIEW))
def current_organisation(request):
    """The organisation named by the X-Org header, with the caller's role in it."""
    org, membership = request._request.org, request._request.membership
    return Response(
        CurrentOrganisationSerializer(
            {
                "id": org.pk,
                "slug": org.slug,
                "name": org.name,
                "role": membership.role,
                "logo_url": identity.logo_url(org.pk),
                "photo_url": identity.photo_urls([request.user.pk]).get(request.user.pk),
            }
        ).data
    )


class PublicSchemaView(SpectacularAPIView):
    """The API schema is public: it describes endpoints and carries no data."""

    authentication_classes: list = []
    permission_classes = [Public]


class CsrfSerializer(serializers.Serializer):
    csrfToken = serializers.CharField()  # noqa: N815 (the name clients expect)


@extend_schema(responses=CsrfSerializer)
@api_view(["GET"])
@authentication_classes([])
@permission_classes([Public])
def csrf(request):
    """Set the CSRF cookie and return the token. The app sends it back as `X-CSRFToken`."""
    return Response(CsrfSerializer({"csrfToken": get_token(request._request)}).data)


@extend_schema(request=None, responses={204: None})
@api_view(["POST"])
@permission_classes([AuthenticatedOnly])
def end_all_sessions(request):
    """Sign out everywhere: end every session of this user, this one included (SEC §3)."""
    for session in UserSession.objects.filter(user=request.user):
        session.end()
    logout(request._request)
    return Response(status=204)
