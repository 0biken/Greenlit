"""The public "apply for the beta" form (/beta).

Open to anyone, so it gives nothing away: every accepted request gets the same answer, whether
it was stored, was a repeat, or filled in the trap field. Nothing here logs what was sent.
"""

from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.response import Response
from rest_framework.settings import api_settings

from apps.core.policy import Public
from apps.core.throttles import BetaApplyThrottle
from apps.staff.models import BetaApplication, BetaTeamType


class BetaApplicationSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    email = serializers.EmailField(max_length=254)
    company = serializers.CharField(max_length=160)
    team_type = serializers.ChoiceField(choices=BetaTeamType.choices)
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")
    # A trap: the page hides this field from people, so only a script fills it in.
    website = serializers.CharField(required=False, allow_blank=True, default="", max_length=500)


class BetaApplicationReceivedSerializer(serializers.Serializer):
    received = serializers.BooleanField()


@extend_schema(
    request=BetaApplicationSerializer, responses={201: BetaApplicationReceivedSerializer}
)
@api_view(["POST"])
@permission_classes([Public])
@throttle_classes([*api_settings.DEFAULT_THROTTLE_CLASSES, BetaApplyThrottle])
def apply(request):
    form = BetaApplicationSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    fields = dict(form.validated_data)
    if not fields.pop("website"):
        # One application per email address; a repeat is dropped by the unique constraint.
        BetaApplication.objects.bulk_create([BetaApplication(**fields)], ignore_conflicts=True)
    return Response(
        BetaApplicationReceivedSerializer({"received": True}).data, status=status.HTTP_201_CREATED
    )
