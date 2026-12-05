"""Project change requests and their reviewable task lists (M11-09)."""

from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from apps.changes import services
from apps.changes.models import ChangeRequest, ChangeState, ChangeTask, TaskKind
from apps.core.flags import flag_required
from apps.core.models import (
    CounterKind,
    Membership,
    MembershipStatus,
    ProjectMember,
    Role,
    display_name,
)
from apps.core.numbering import format_display_id
from apps.core.policy import Action, project_or_404, requires
from apps.core.views_orgs import _run
from apps.runs.models import Release


class TaskSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    position = serializers.IntegerField()
    kind = serializers.ChoiceField(choices=TaskKind.choices)
    title = serializers.CharField()
    detail = serializers.CharField()
    refs = serializers.ListField(child=serializers.CharField())
    assignee_id = serializers.UUIDField(allow_null=True)
    assignee = serializers.CharField(allow_null=True)
    state = serializers.CharField()
    review_state = serializers.CharField()
    origin = serializers.CharField()


class ChangeSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    display_id = serializers.CharField()
    title = serializers.CharField()
    description = serializers.CharField()
    state = serializers.ChoiceField(choices=ChangeState.choices)
    release = serializers.CharField(allow_null=True)
    release_name = serializers.CharField(allow_null=True)
    raised_by = serializers.CharField(allow_null=True)
    impact = serializers.DictField()
    job_id = serializers.UUIDField(allow_null=True)
    tasks = TaskSerializer(many=True)


class ChangeInput(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=services.DESCRIPTION_MAX)
    release = serializers.CharField(required=False, allow_blank=True)


class ChangeEdit(serializers.Serializer):
    title = serializers.CharField(max_length=200, required=False)
    description = serializers.CharField(max_length=services.DESCRIPTION_MAX, required=False)
    release = serializers.CharField(required=False, allow_blank=True, allow_null=True)


class TaskInput(serializers.Serializer):
    kind = serializers.ChoiceField(choices=TaskKind.choices)
    title = serializers.CharField(max_length=200)
    detail = serializers.CharField(required=False, allow_blank=True)
    refs = serializers.ListField(child=serializers.CharField(max_length=30), required=False)


class TaskReview(serializers.Serializer):
    decision = serializers.ChoiceField(choices=("accepted", "rejected", "draft"), required=False)
    title = serializers.CharField(max_length=200, required=False)
    detail = serializers.CharField(required=False, allow_blank=True)


class TaskAssign(serializers.Serializer):
    assignee_id = serializers.UUIDField(allow_null=True)


class ChangeDecision(serializers.Serializer):
    approve = serializers.BooleanField()
    reason = serializers.CharField(max_length=1000, required=False, allow_blank=True)


class TaskDone(serializers.Serializer):
    done = serializers.BooleanField(default=True)


def _change_or_404(project, ident: UUID) -> ChangeRequest:
    row = ChangeRequest.objects.filter(project=project, pk=ident).first()
    if row is None:
        raise NotFound()
    return row


def _task_or_404(change: ChangeRequest, ident: UUID) -> ChangeTask:
    row = change.tasks.select_related("assignee", "change_request").filter(pk=ident).first()
    if row is None:
        raise NotFound()
    return row


def _data(change: ChangeRequest) -> dict:
    return {
        "id": change.pk,
        "display_id": format_display_id(CounterKind.CHANGE_REQUEST, change.display_no),
        "title": change.title,
        "description": change.description,
        "state": change.state,
        "release": str(change.release_id) if change.release_id else None,
        "release_name": change.release.name if change.release is not None else None,
        "raised_by": display_name(change.raised_by),
        "impact": change.impact,
        "job_id": change.job_id,
        "tasks": [
            {
                "id": task.pk,
                "position": task.position,
                "kind": task.kind,
                "title": task.title,
                "detail": task.detail,
                "refs": task.refs,
                "assignee_id": task.assignee_id,
                "assignee": display_name(task.assignee),
                "state": task.state,
                "review_state": task.review_state,
                "origin": task.origin,
            }
            for task in change.tasks.select_related("assignee").order_by("position")
        ],
    }


def _release(project, name: str | None):
    if not name:
        return None
    row = Release.objects.filter(project=project, name=name).first()
    if row is None:
        raise ValidationError({"release": "Choose a release on this project."})
    return row


def _assignee(project, user_id):
    if user_id is None:
        return None
    person = (
        Membership.objects.filter(
            user_id=user_id, status=MembershipStatus.ACTIVE, role=Role.DEVELOPER
        )
        .select_related("user")
        .first()
    )
    if (
        person is None
        or not ProjectMember.objects.filter(project=project, user_id=user_id).exists()
    ):
        raise ValidationError({"assignee_id": "Choose a developer on this project."})
    return person.user


@extend_schema(
    request=ChangeInput, responses={200: ChangeSerializer(many=True), 201: ChangeSerializer}
)
@api_view(["GET", "POST"])
@permission_classes(
    [*requires({"GET": Action.VIEW, "POST": Action.RAISE_CHANGE}), flag_required("chg")]
)
def changes(request, key: str):
    project = project_or_404(request, key)
    if request.method == "GET":
        rows = (
            ChangeRequest.objects.filter(project=project)
            .select_related("release", "raised_by")
            .order_by("-created_at")
        )
        return Response(ChangeSerializer([_data(row) for row in rows], many=True).data)
    body = ChangeInput(data=request.data)
    body.is_valid(raise_exception=True)
    values = body.validated_data
    row = _run(
        services.raise_change,
        project,
        request.user,
        title=values["title"],
        description=values["description"],
        release=_release(project, values.get("release")),
    )
    row = ChangeRequest.objects.select_related("release", "raised_by").get(pk=row.pk)
    return Response(ChangeSerializer(_data(row)).data, status=status.HTTP_201_CREATED)


@extend_schema(request=ChangeEdit, responses=ChangeSerializer)
@api_view(["GET", "PATCH"])
@permission_classes(
    [*requires({"GET": Action.VIEW, "PATCH": Action.RAISE_CHANGE}), flag_required("chg")]
)
def change_detail(request, key: str, change_id: UUID):
    project = project_or_404(request, key)
    row = _change_or_404(project, change_id)
    if request.method == "PATCH":
        body = ChangeEdit(data=request.data)
        body.is_valid(raise_exception=True)
        values = dict(body.validated_data)
        if "release" in values:
            values["release"] = _release(project, values.pop("release"))
        row = _run(services.edit_change, row, request.user, **values)
    row = ChangeRequest.objects.select_related("release", "raised_by").get(pk=row.pk)
    return Response(ChangeSerializer(_data(row)).data)


@extend_schema(request=None, responses={202: ChangeSerializer})
@api_view(["POST"])
@permission_classes([*requires(Action.RAISE_CHANGE), flag_required("chg")])
def replan(request, key: str, change_id: UUID):
    row = _change_or_404(project_or_404(request, key), change_id)
    _run(services.start_planning, row, request.user)
    return Response(ChangeSerializer(_data(row)).data, status=status.HTTP_202_ACCEPTED)


@extend_schema(request=TaskInput, responses={200: TaskSerializer, 201: TaskSerializer})
@api_view(["POST"])
@permission_classes([*requires(Action.RAISE_CHANGE), flag_required("chg")])
def tasks(request, key: str, change_id: UUID):
    project = project_or_404(request, key)
    row = _change_or_404(project, change_id)
    body = TaskInput(data=request.data)
    body.is_valid(raise_exception=True)
    task = _run(services.add_task, row, request.user, **body.validated_data)
    return Response(TaskSerializer(_task_data(task)).data, status=status.HTTP_201_CREATED)


def _task_data(task):
    return {
        "id": task.pk,
        "position": task.position,
        "kind": task.kind,
        "title": task.title,
        "detail": task.detail,
        "refs": task.refs,
        "assignee_id": task.assignee_id,
        "assignee": display_name(task.assignee),
        "state": task.state,
        "review_state": task.review_state,
        "origin": task.origin,
    }


@extend_schema(request=TaskReview, responses=TaskSerializer)
@api_view(["PATCH"])
@permission_classes([*requires(Action.RAISE_CHANGE), flag_required("chg")])
def task_review(request, key: str, change_id: UUID, task_id: UUID):
    project = project_or_404(request, key)
    change = _change_or_404(project, change_id)
    task = _task_or_404(change, task_id)
    body = TaskReview(data=request.data)
    body.is_valid(raise_exception=True)
    values = body.validated_data
    decision = values.pop("decision", None)
    task = _run(services.review_task, task, request.user, decision=decision, **values)
    return Response(TaskSerializer(_task_data(task)).data)


@extend_schema(request=ChangeDecision, responses=ChangeSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.RAISE_CHANGE), flag_required("chg")])
def decide(request, key: str, change_id: UUID):
    project = project_or_404(request, key)
    change = _change_or_404(project, change_id)
    body = ChangeDecision(data=request.data)
    body.is_valid(raise_exception=True)
    values = body.validated_data
    change = _run(
        services.decide,
        change,
        request.user,
        approve=values["approve"],
        reason=values.get("reason", ""),
    )
    return Response(ChangeSerializer(_data(change)).data)


@extend_schema(request=TaskAssign, responses=TaskSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.ASSIGN), flag_required("chg")])
def assign(request, key: str, change_id: UUID, task_id: UUID):
    project = project_or_404(request, key)
    task = _task_or_404(_change_or_404(project, change_id), task_id)
    body = TaskAssign(data=request.data)
    body.is_valid(raise_exception=True)
    assignee = _assignee(project, body.validated_data["assignee_id"])
    task = _run(services.assign_task, task, request.user, assignee)
    return Response(TaskSerializer(_task_data(task)).data)


@extend_schema(request=TaskDone, responses=TaskSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.RAISE_CHANGE), flag_required("chg")])
def task_done(request, key: str, change_id: UUID, task_id: UUID):
    project = project_or_404(request, key)
    task = _task_or_404(_change_or_404(project, change_id), task_id)
    body = TaskDone(data=request.data)
    body.is_valid(raise_exception=True)
    task = _run(services.set_task_done, task, request.user, body.validated_data["done"])
    return Response(TaskSerializer(_task_data(task)).data)
