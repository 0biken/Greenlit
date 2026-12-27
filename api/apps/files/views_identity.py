"""An organisation's logo and a member's own photo (UI-6). The rules are in `identity.py`."""

from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.decorators import (
    api_view,
    parser_classes,
    permission_classes,
    throttle_classes,
)
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.core.models import User
from apps.core.policy import Action, requires
from apps.core.throttles import IpThrottle, OrgThrottle, UploadThrottle, UserThrottle
from apps.core.views_orgs import _run
from apps.files import identity
from apps.files.models import IdentityKind
from apps.files.scanner import ScannerUnavailable

# Room for the form around the picture.
MAX_REQUEST_BYTES = identity.MAX_BYTES + 64 * 1024


class PictureUploadThrottle(UploadThrottle):
    """Counts pictures sent. Taking one down is never blocked."""

    def allow_request(self, request, view):
        return request.method != "PUT" or super().allow_request(request, view)


class PictureUploadSerializer(serializers.Serializer):
    image = serializers.FileField(help_text="PNG, JPEG or WebP, up to 5 MB")


class LogoSerializer(serializers.Serializer):
    logo_url = serializers.CharField(help_text="A link valid for 15 minutes")


class PhotoSerializer(serializers.Serializer):
    photo_url = serializers.CharField(help_text="A link valid for 15 minutes")


def _refuse(message: str, code: str, status_code: int = status.HTTP_400_BAD_REQUEST) -> Response:
    return Response({"detail": message, "code": code}, status=status_code)


def _set(request, kind: IdentityKind, user: User | None) -> Response | None:
    """Store the picture in the request. Returns a refusal, or None when it is stored."""
    # Decided from the header, so an oversized upload is not read at all.
    if int(request.META.get("CONTENT_LENGTH") or 0) > MAX_REQUEST_BYTES:
        return _refuse(identity.TOO_LARGE, "too_large")
    upload = request.FILES.get("image")
    if upload is None:
        return _refuse("Choose a picture.", "missing")
    org_id = request._request.org.pk
    try:
        _run(identity.set_image, org_id, kind, user, upload, upload.size, request.user)
    except ScannerUnavailable:
        return _refuse(
            "We can't check pictures for malware right now. Try again in a few minutes.",
            "scanner_unavailable",
            status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return None


@extend_schema(methods=["PUT"], request=PictureUploadSerializer, responses={200: LogoSerializer})
@extend_schema(methods=["DELETE"], request=None, responses={204: None})
@api_view(["PUT", "DELETE"])
@permission_classes(requires(Action.MANAGE_MEMBERS))
@parser_classes([MultiPartParser])
@throttle_classes([IpThrottle, UserThrottle, OrgThrottle, PictureUploadThrottle])
def org_logo(request):
    """PUT: set or replace the organisation's logo. DELETE: remove it."""
    org_id = request._request.org.pk
    if request.method == "DELETE":
        identity.remove_image(org_id, IdentityKind.ORG_LOGO, None, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)
    refusal = _set(request, IdentityKind.ORG_LOGO, None)
    return refusal or Response(LogoSerializer({"logo_url": identity.logo_url(org_id)}).data)


@extend_schema(methods=["PUT"], request=PictureUploadSerializer, responses={200: PhotoSerializer})
@extend_schema(methods=["DELETE"], request=None, responses={204: None})
@api_view(["PUT", "DELETE"])
@permission_classes(requires(Action.VIEW))
@parser_classes([MultiPartParser])
@throttle_classes([IpThrottle, UserThrottle, OrgThrottle, PictureUploadThrottle])
def my_photo(request):
    """PUT: set or replace your own photo in this organisation. DELETE: remove it."""
    if request.method == "DELETE":
        identity.remove_image(
            request._request.org.pk, IdentityKind.MEMBER_PHOTO, request.user, request.user
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
    refusal = _set(request, IdentityKind.MEMBER_PHOTO, request.user)
    if refusal:
        return refusal
    url = identity.photo_urls([request.user.pk])[request.user.pk]
    return Response(PhotoSerializer({"photo_url": url}).data)
