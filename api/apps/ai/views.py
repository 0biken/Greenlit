"""AI usage & monthly allowance endpoint (M9-09)."""

from django.conf import settings
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.ai.usage import usage, usage_breakdown
from apps.core.policy import Action, requires


class FeatureUsageSerializer(serializers.Serializer):
    feature = serializers.CharField()
    calls = serializers.IntegerField()
    tokens_in = serializers.IntegerField()
    tokens_out = serializers.IntegerField()
    credits = serializers.IntegerField()


class AiUsageSerializer(serializers.Serializer):
    used = serializers.IntegerField()
    allowance = serializers.IntegerField()
    left = serializers.IntegerField()
    resets_on = serializers.DateTimeField()
    tokens_per_credit = serializers.IntegerField()
    by_feature = FeatureUsageSerializer(many=True)


@extend_schema(responses=AiUsageSerializer)
@api_view(["GET"])
@permission_classes(requires(Action.VIEW))
def ai_usage(request):
    """Current month's AI credit usage, allowance, and per-feature breakdown for this org."""
    org_id = request._request.org.pk
    current = usage(org_id)
    data = {
        "used": current.used,
        "allowance": current.allowance,
        "left": current.left,
        "resets_on": current.resets_on,
        "tokens_per_credit": settings.AI_TOKENS_PER_CREDIT,
        "by_feature": usage_breakdown(org_id),
    }
    return Response(AiUsageSerializer(data).data)
