"""Screens API (FR-SHOT-01 to 04; flag `shot`). Records the user cannot see are 404."""

from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from apps.core.flags import flag_required
from apps.core.jobs import describe
from apps.core.models import Job, Project
from apps.core.policy import Action, can, project_or_404, requires
from apps.core.services import ServiceError
from apps.core.views_orgs import _run
from apps.files.services import download_url
from apps.plans.views import plan_or_404
from apps.screens import services
from apps.screens.models import IdeaState, Screen, ScreenIdea, UserFlow
from apps.sources.models import SourceDocument, SourceKind

# --- response shapes -------------------------------------------------------------------------


class RegionSerializer(serializers.Serializer):
    x = serializers.FloatField()
    y = serializers.FloatField()
    width = serializers.FloatField()
    height = serializers.FloatField()


class ScreenIdeaSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    title = serializers.CharField()
    kind = serializers.CharField()
    steps = serializers.ListField(child=serializers.CharField())
    expected = serializers.CharField()
    region = RegionSerializer(allow_null=True)
    assumption = serializers.BooleanField()
    state = serializers.ChoiceField(choices=IdeaState.choices)
    reject_reason = serializers.CharField(allow_blank=True)


class ScreenSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    label = serializers.CharField()  # type: ignore[assignment]  # a field named label
    position = serializers.IntegerField()
    name = serializers.CharField()
    purpose = serializers.CharField(allow_blank=True)
    width = serializers.IntegerField()
    height = serializers.IntegerField()
    image_url = serializers.CharField(allow_null=True)
    ideas = ScreenIdeaSerializer(many=True)


class FlowStepSerializer(serializers.Serializer):
    screen_id = serializers.UUIDField()
    label = serializers.CharField()  # type: ignore[assignment]  # a field named label
    name = serializers.CharField()
    action = serializers.CharField()


class UserFlowSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    steps = FlowStepSerializer(many=True)


class ScreenJobSerializer(serializers.Serializer):
    state = serializers.CharField()
    running = serializers.BooleanField()
    progress = serializers.CharField(allow_blank=True)
    error = serializers.CharField(allow_blank=True)


class ScreenSetRowSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    title = serializers.CharField()
    state = serializers.CharField()
    screens = serializers.IntegerField()
    ideas = serializers.IntegerField()
    flows = serializers.IntegerField()
    created_at = serializers.DateTimeField()


class ScreenSetSerializer(ScreenSetRowSerializer):
    failure = serializers.CharField(allow_blank=True)
    notice = serializers.CharField()
    can_edit = serializers.BooleanField()
    job = ScreenJobSerializer(allow_null=True)
    screen_list = ScreenSerializer(many=True)
    flow_list = UserFlowSerializer(many=True)


# --- request shapes --------------------------------------------------------------------------


class ScreenSetCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200, required=False, allow_blank=True)
    file_ids = serializers.ListField(
        child=serializers.UUIDField(), max_length=services.MAX_SCREENS, allow_empty=False
    )


class ScreenRenameSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)


class IdeaDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=("accepted", "rejected", "draft"))
    reason = serializers.CharField(max_length=300, required=False, allow_blank=True)


class ToPlanSerializer(serializers.Serializer):
    plan = serializers.CharField(help_text="The plan's number, TP-n or id")
    idea_ids = serializers.ListField(child=serializers.UUIDField(), required=False)
    flow_id = serializers.UUIDField(required=False)


class ToPlanResultSerializer(serializers.Serializer):
    cases = serializers.ListField(child=serializers.CharField())


# --- helpers ---------------------------------------------------------------------------------


def _sets(project: Project):
    return SourceDocument.objects.filter(project=project, kind=SourceKind.SCREENSHOT_SET)


def set_or_404(project: Project, set_id: UUID) -> SourceDocument:
    document = _sets(project).filter(pk=set_id).first()
    if document is None:
        raise NotFound()
    return document


def _row(document: SourceDocument) -> dict:
    return {
        "id": document.pk,
        "title": document.title,
        "state": document.state,
        "screens": Screen.objects.filter(source=document).count(),
        "ideas": ScreenIdea.objects.filter(screen__source=document).count(),
        "flows": UserFlow.objects.filter(source=document).count(),
        "created_at": document.created_at,
    }


def _image(screen: Screen) -> str | None:
    try:
        return download_url(screen.file)
    except ServiceError:
        return None  # still being checked, or refused


def _detail(request, document: SourceDocument) -> Response:
    screens = list(Screen.objects.filter(source=document).select_related("file"))
    ideas: dict = {}
    for idea in ScreenIdea.objects.filter(screen__source=document).order_by("created_at"):
        ideas.setdefault(idea.screen_id, []).append(idea)
    by_id = {str(s.pk): s for s in screens}
    job = Job.objects.filter(pk=document.job_id).first() if document.job_id else None
    shown = describe(job)
    data = {
        **_row(document),
        "failure": document.failure,
        "notice": services.TEST_DATA_NOTICE,
        "can_edit": can(request._request.membership.role, Action.WRITE_TESTING),
        "job": shown,
        "screen_list": [
            {
                "id": s.pk,
                "label": s.label,
                "position": s.position,
                "name": s.name,
                "purpose": s.purpose,
                "width": s.width,
                "height": s.height,
                "image_url": _image(s),
                "ideas": [
                    {
                        "id": i.pk,
                        "title": i.title,
                        "kind": i.kind,
                        "steps": i.steps,
                        "expected": i.expected,
                        "region": i.region,
                        "assumption": i.assumption,
                        "state": i.state,
                        "reject_reason": i.reject_reason,
                    }
                    for i in ideas.get(s.pk, [])
                ],
            }
            for s in screens
        ],
        "flow_list": [
            {
                "id": f.pk,
                "name": f.name,
                "steps": [
                    {
                        "screen_id": step["screen_id"],
                        "label": by_id[step["screen_id"]].label,
                        "name": by_id[step["screen_id"]].name,
                        "action": step["action"],
                    }
                    for step in f.steps
                    if step.get("screen_id") in by_id
                ],
            }
            for f in UserFlow.objects.filter(source=document).order_by("created_at")
        ],
    }
    return Response(ScreenSetSerializer(data).data)


# --- views -----------------------------------------------------------------------------------


@extend_schema(
    methods=["GET"], responses=ScreenSetRowSerializer(many=True), operation_id="screen_sets_list"
)
@extend_schema(
    methods=["POST"],
    request=ScreenSetCreateSerializer,
    responses=ScreenSetSerializer,
    operation_id="screen_sets_create",
)
@api_view(["GET", "POST"])
@permission_classes(
    [*requires({"GET": Action.VIEW, "POST": Action.WRITE_TESTING}), flag_required("shot")]
)
def screen_sets(request, key: str):
    """GET: the project's screenshot sets. POST: a new set from uploaded screenshots (kind
    `screenshot`), read by the AI once every file has passed its checks."""
    project = project_or_404(request, key)
    if request.method == "GET":
        rows = [_row(d) for d in _sets(project).order_by("-created_at")]
        return Response(ScreenSetRowSerializer(rows, many=True).data)
    body = ScreenSetCreateSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    document = _run(
        services.create_set,
        project,
        request.user,
        title=body.validated_data.get("title", ""),
        file_ids=body.validated_data["file_ids"],
    )
    return _detail(request, document)


@extend_schema(responses=ScreenSetSerializer)
@api_view(["GET"])
@permission_classes([*requires(Action.VIEW), flag_required("shot")])
def screen_set(request, key: str, set_id: UUID):
    return _detail(request, set_or_404(project_or_404(request, key), set_id))


@extend_schema(request=None, responses=ScreenSetSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.WRITE_TESTING), flag_required("shot")])
def read_again(request, key: str, set_id: UUID):
    """Read the set again: screens without ideas are sent, the rest are kept."""
    document = set_or_404(project_or_404(request, key), set_id)
    _run(services.start_reading, document, request.user)
    document.refresh_from_db()
    return _detail(request, document)


@extend_schema(request=ScreenRenameSerializer, responses=ScreenSetSerializer)
@api_view(["PATCH"])
@permission_classes([*requires(Action.WRITE_TESTING), flag_required("shot")])
def screen(request, key: str, set_id: UUID, screen_id: UUID):
    document = set_or_404(project_or_404(request, key), set_id)
    found = Screen.objects.filter(source=document, pk=screen_id).first()
    if found is None:
        raise NotFound()
    body = ScreenRenameSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    _run(services.rename_screen, found, request.user, body.validated_data["name"])
    return _detail(request, document)


@extend_schema(request=IdeaDecisionSerializer, responses=ScreenSetSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.WRITE_TESTING), flag_required("shot")])
def idea(request, key: str, set_id: UUID, idea_id: UUID):
    document = set_or_404(project_or_404(request, key), set_id)
    found = ScreenIdea.objects.filter(screen__source=document, pk=idea_id).first()
    if found is None:
        raise NotFound()
    body = IdeaDecisionSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    _run(
        services.decide_idea,
        found,
        request.user,
        body.validated_data["decision"],
        body.validated_data.get("reason", ""),
    )
    return _detail(request, document)


@extend_schema(request=ToPlanSerializer, responses=ToPlanResultSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.WRITE_TESTING), flag_required("shot")])
def to_plan(request, key: str, set_id: UUID):
    """Accepted ideas, or one flow, become cases in the plan's draft."""
    project = project_or_404(request, key)
    document = set_or_404(project, set_id)
    body = ToPlanSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    plan = plan_or_404(project, body.validated_data["plan"])
    flow = None
    if body.validated_data.get("flow_id"):
        flow = UserFlow.objects.filter(source=document, pk=body.validated_data["flow_id"]).first()
        if flow is None:
            raise NotFound()
    cases = _run(
        services.to_plan,
        document,
        request.user,
        plan,
        idea_ids=body.validated_data.get("idea_ids"),
        flow=flow,
    )
    return Response(ToPlanResultSerializer({"cases": cases}).data)
