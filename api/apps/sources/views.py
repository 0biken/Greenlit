from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from apps.ai.serializers import AcceptManySerializer, ReviewSerializer
from apps.core.choices import Origin, Priority, ReviewState
from apps.core.flags import flag_required
from apps.core.models import Project
from apps.core.paging import PAGE_PARAMETERS, Page
from apps.core.policy import Action, project_or_404, requires
from apps.core.views_jobs import JobProgressSerializer
from apps.core.views_orgs import _run
from apps.requirements.views import requirement_or_404
from apps.sources import importing, queries, services
from apps.sources.models import SourceDocument, SourceKind, SourceState

# --- shapes ----------------------------------------------------------------------------------


class SourceScreenshotSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    file_id = serializers.UUIDField()
    file_name = serializers.CharField()
    position = serializers.IntegerField()
    title = serializers.CharField()
    state = serializers.CharField()


class SourceRowSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    title = serializers.CharField()
    kind = serializers.ChoiceField(choices=SourceKind.choices)
    state = serializers.ChoiceField(choices=SourceState.choices)
    failure = serializers.CharField(allow_blank=True)
    pages = serializers.IntegerField()
    pasted = serializers.BooleanField()
    file_name = serializers.CharField(allow_null=True)
    test_data_confirmed = serializers.BooleanField()
    added_by = serializers.CharField(allow_null=True)
    added_at = serializers.DateTimeField()
    drafts = serializers.IntegerField()
    accepted = serializers.IntegerField()
    rejected = serializers.IntegerField()
    job = JobProgressSerializer(allow_null=True)
    screenshot_count = serializers.IntegerField()
    imported_defects = serializers.IntegerField()


class SourcePageSerializer(serializers.Serializer):
    page = serializers.IntegerField()
    start = serializers.IntegerField(help_text="Where this page starts in the whole text")
    text = serializers.CharField(allow_blank=True)


class SourceItemSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    number = serializers.IntegerField()
    display_id = serializers.CharField()
    title = serializers.CharField()
    text = serializers.CharField()
    priority = serializers.ChoiceField(choices=Priority.choices)
    review_state = serializers.ChoiceField(choices=ReviewState.choices)
    origin = serializers.ChoiceField(choices=Origin.choices)
    page = serializers.IntegerField(allow_null=True)
    start = serializers.IntegerField(allow_null=True)
    end = serializers.IntegerField(allow_null=True)
    vague = serializers.BooleanField()
    possible_duplicate_of = serializers.CharField(allow_null=True)
    assumptions = serializers.ListField(child=serializers.CharField())


class SourceActionsSerializer(serializers.Serializer):
    review = serializers.BooleanField()
    import_report = serializers.BooleanField()


class SourceDetailSerializer(SourceRowSerializer):
    screens = SourceScreenshotSerializer(many=True)
    text_pages = SourcePageSerializer(many=True)
    items = SourceItemSerializer(many=True)
    gaps = serializers.ListField(child=serializers.CharField())
    left_out = serializers.IntegerField(help_text="Drafts dropped because a check failed")
    allowance_message = serializers.CharField(allow_blank=True)
    fast_accepts = serializers.IntegerField(allow_null=True)
    actions = SourceActionsSerializer()


class ScreenshotInputSerializer(serializers.Serializer):
    file_id = serializers.UUIDField()
    title = serializers.CharField(max_length=200, allow_blank=True)


class SourceCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200, required=False, allow_blank=True)
    file_id = serializers.UUIDField(required=False, help_text="A file uploaded with kind prd")
    qa_report_file_id = serializers.UUIDField(
        required=False, help_text="A PDF or DOCX uploaded with kind qa_report"
    )
    text = serializers.CharField(
        max_length=services.MAX_PASTED_CHARS, required=False, help_text="Or the PRD pasted as text"
    )
    test_data_confirmed = serializers.BooleanField(required=False, default=False)
    screens = serializers.ListField(
        child=ScreenshotInputSerializer(), required=False, min_length=1, max_length=30
    )


# --- lookups ---------------------------------------------------------------------------------


def source_or_404(
    project: Project, source_id: UUID, *, include_screenshot_sets: bool = False
) -> SourceDocument:
    documents = SourceDocument.objects.filter(project=project, pk=source_id)
    if not include_screenshot_sets:
        documents = documents.exclude(kind=SourceKind.SCREENSHOT_SET)
    document = (
        documents.select_related("file", "created_by", "project")
        .prefetch_related("screenshots__file")
        .first()
    )
    if document is None:
        raise NotFound()
    return document


def _detail(request, document: SourceDocument) -> Response:
    data = queries.detail(document, request._request.membership)
    return Response(SourceDetailSerializer(data).data)


# --- views -----------------------------------------------------------------------------------


@extend_schema(
    parameters=PAGE_PARAMETERS,
    request=SourceCreateSerializer,
    responses={200: SourceRowSerializer(many=True), 201: SourceDetailSerializer},
)
@api_view(["GET", "POST"])
@permission_classes(
    [*requires({"GET": Action.VIEW, "POST": Action.WRITE_TESTING}), flag_required("plan")]
)
def sources(request, key: str):
    """GET: project sources. POST: add pasted/uploaded PRD text or an ordered screenshot set."""
    project = project_or_404(request, key)
    if request.method == "GET":
        page = Page(request)
        rows = queries.source_list(project, page)
        return page.response(SourceRowSerializer(rows, many=True).data)
    body = SourceCreateSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data
    modes = [
        bool(data.get("file_id")),
        bool(data.get("qa_report_file_id")),
        bool(data.get("text")),
        bool(data.get("screens")),
    ]
    if sum(modes) != 1:
        raise ValidationError(
            {"detail": "Send one uploaded PRD, QA report, pasted text or screenshot set."}
        )
    if data.get("screens"):
        made = _run(
            services.create_screenshot_set,
            project,
            request.user,
            title=data.get("title", ""),
            screens=data["screens"],
            test_data_confirmed=data["test_data_confirmed"],
        )
    elif data.get("file_id"):
        made = _run(
            services.create_from_file,
            project,
            request.user,
            file_id=data["file_id"],
            title=data.get("title", ""),
        )
    elif data.get("qa_report_file_id"):
        made = _run(
            services.create_qa_report,
            project,
            request.user,
            file_id=data["qa_report_file_id"],
            title=data.get("title", ""),
        )
    else:
        made = _run(
            services.create_from_text,
            project,
            request.user,
            title=data.get("title", ""),
            text=data["text"],
        )
    response = _detail(
        request,
        source_or_404(
            project, made.pk, include_screenshot_sets=made.kind == SourceKind.SCREENSHOT_SET
        ),
    )
    response.status_code = status.HTTP_201_CREATED
    return response


@extend_schema(responses=SourceDetailSerializer)
@api_view(["GET"])
@permission_classes([*requires(Action.VIEW), flag_required("plan")])
def source_detail(request, key: str, source_id: UUID):
    """One source: its text by page, the requirements drafted from it with where each is stated,
    the questions the AI could not answer, and the progress of any job still running."""
    return _detail(
        request,
        source_or_404(project_or_404(request, key), source_id, include_screenshot_sets=True),
    )


@extend_schema(request=None, responses=SourceDetailSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.WRITE_TESTING), flag_required("plan")])
def draft(request, key: str, source_id: UUID):
    """Draft requirements from this source again. Passages that already have a draft are
    skipped, and unchanged text costs nothing."""
    document = source_or_404(project_or_404(request, key), source_id)
    _run(services.queue_drafting, document, request.user)
    return _detail(request, document)


@extend_schema(request=None, responses=SourceDetailSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.WRITE_TESTING), flag_required("plan")])
def import_report(request, key: str, source_id: UUID):
    """Start F4: turn a parsed legacy QA report into human-reviewable defect drafts."""
    document = source_or_404(project_or_404(request, key), source_id)
    _run(importing.queue_import, document, request.user)
    return _detail(request, document)


@extend_schema(request=AcceptManySerializer, responses=SourceDetailSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.WRITE_TESTING), flag_required("plan")])
def accept(request, key: str, source_id: UUID):
    """Accept up to 20 of this source's drafts at once (AI §6)."""
    document = source_or_404(project_or_404(request, key), source_id)
    body = AcceptManySerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data
    _run(services.accept_many, document, request.user, data["numbers"], data.get("viewed_ms"))
    return _detail(request, document)


@extend_schema(request=ReviewSerializer, responses={204: None})
@api_view(["POST"])
@permission_classes([*requires(Action.WRITE_TESTING), flag_required("plan")])
def review(request, key: str, requirement_id: str):
    """Accept or reject a drafted requirement (FR-PLAN-04). Only accepted requirements count
    towards coverage, readiness and reports."""
    project = project_or_404(request, key)
    requirement = requirement_or_404(project, requirement_id)
    body = ReviewSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data
    _run(
        services.decide,
        project,
        requirement,
        request.user,
        data["decision"],
        reason=data["reason"],
        viewed_ms=data.get("viewed_ms"),
    )
    return Response(status=status.HTTP_204_NO_CONTENT)
