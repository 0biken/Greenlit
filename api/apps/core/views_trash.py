"""Self-serve Trash & 30-day soft-delete recovery endpoints (M9-07)."""

from datetime import timedelta

from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from apps.core import audit
from apps.core.models import Project
from apps.core.paging import PAGE_PARAMETERS, Page
from apps.core.policy import Action, requires
from apps.core.purge import PURGE_AFTER_DAYS
from apps.defects.models import Defect


class TrashItemSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    kind = serializers.ChoiceField(choices=["project", "defect"])
    display_id = serializers.CharField()
    title = serializers.CharField()
    deleted_at = serializers.DateTimeField()
    purge_at = serializers.DateTimeField()


class TrashRestoreSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=["project", "defect"])
    id = serializers.UUIDField()


@extend_schema(parameters=PAGE_PARAMETERS, responses=TrashItemSerializer(many=True))
@api_view(["GET"])
@permission_classes(requires(Action.MANAGE_MEMBERS))
def trash_list(request):
    """List soft-deleted projects and defects eligible for 30-day recovery (M9-07)."""
    org = request._request.org
    page = Page(request)
    items: list[dict] = []

    for proj in Project.all_objects.filter(org_id=org.pk, deleted_at__isnull=False):
        assert proj.deleted_at is not None
        items.append(
            {
                "id": proj.pk,
                "kind": "project",
                "display_id": proj.key,
                "title": proj.name,
                "deleted_at": proj.deleted_at,
                "purge_at": proj.deleted_at + timedelta(days=PURGE_AFTER_DAYS),
            }
        )

    defects = Defect.all_objects.filter(org_id=org.pk, deleted_at__isnull=False)
    page.total = len(items) + defects.count()
    # No row past the end of this page can move onto it when the two kinds are put together.
    for defect in defects.select_related("project").order_by("-deleted_at", "pk")[: page.end]:
        assert defect.deleted_at is not None
        items.append(
            {
                "id": defect.pk,
                "kind": "defect",
                "display_id": f"{defect.project.key} · BUG-{defect.display_no}",
                "title": defect.title,
                "deleted_at": defect.deleted_at,
                "purge_at": defect.deleted_at + timedelta(days=PURGE_AFTER_DAYS),
            }
        )

    items.sort(key=lambda row: row["deleted_at"], reverse=True)
    return page.response(TrashItemSerializer(items[page.offset : page.end], many=True).data)


@extend_schema(request=TrashRestoreSerializer, responses={204: None})
@api_view(["POST"])
@permission_classes(requires(Action.MANAGE_MEMBERS))
def trash_restore(request):
    """Restore a soft-deleted project or defect inside this organisation (M9-07)."""
    body = TrashRestoreSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    kind = body.validated_data["kind"]
    item_id = body.validated_data["id"]
    org = request._request.org

    with transaction.atomic():
        if kind == "project":
            proj = Project.all_objects.filter(
                org_id=org.pk, pk=item_id, deleted_at__isnull=False
            ).first()
            if proj is None:
                raise NotFound()
            if Project.objects.filter(org_id=org.pk, key=proj.key).exists():
                raise ValidationError(
                    {"detail": f"An active project with key {proj.key} already exists."}
                )
            Project.all_objects.filter(pk=proj.pk).update(deleted_at=None)
            audit.record("trash.restored", "project", proj.pk, actor=request.user)
        else:
            defect = (
                Defect.all_objects.filter(org_id=org.pk, pk=item_id, deleted_at__isnull=False)
                .select_related("project")
                .first()
            )
            if defect is None:
                raise NotFound()
            if defect.project.deleted_at is not None:
                raise ValidationError(
                    {"detail": f"Restore the project {defect.project.key} first."}
                )
            Defect.all_objects.filter(pk=defect.pk).update(deleted_at=None)
            audit.record("trash.restored", "defect", defect.pk, actor=request.user)

    return Response(status=204)
