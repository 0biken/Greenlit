from uuid import UUID

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from apps.core.choices import Priority, ReviewState
from apps.core.flags import flag_required
from apps.core.models import CounterKind, Membership, MembershipStatus, Project
from apps.core.numbering import parse_display_id
from apps.core.paging import PAGE_PARAMETERS, Page
from apps.core.policy import Action, can, project_or_404, requires, visible_projects
from apps.core.services import ServiceError
from apps.core.views_orgs import _run
from apps.defects import queries, reporting, status
from apps.defects.models import Defect, QaStatus, RetestOutcome, TrackerStatus
from apps.runs.models import CaseResult, Release

# --- shapes ----------------------------------------------------------------------------------


class DefectStateSerializer(serializers.Serializer):
    display_id = serializers.CharField()
    tracker_status = serializers.CharField()
    qa_status = serializers.CharField()
    shown_as = serializers.CharField()


class DefectRowSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    display_id = serializers.CharField()
    title = serializers.CharField()
    severity = serializers.ChoiceField(choices=Priority.choices, allow_blank=True)
    tracker_status = serializers.ChoiceField(choices=TrackerStatus.choices)
    qa_status = serializers.ChoiceField(choices=QaStatus.choices)
    shown_as = serializers.CharField()
    chip = serializers.CharField()
    owner_name = serializers.CharField(allow_null=True)
    assignee_name = serializers.CharField(allow_null=True)
    release = serializers.CharField(allow_null=True)
    age_days = serializers.IntegerField()
    created_at = serializers.DateTimeField()


class EvidenceSerializer(serializers.Serializer):
    display_id = serializers.CharField()
    file_id = serializers.UUIDField()
    name = serializers.CharField()
    mime = serializers.CharField()
    state = serializers.CharField()


class RetestRowSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    outcome = serializers.ChoiceField(choices=RetestOutcome.choices)
    by = serializers.CharField(allow_null=True)
    at = serializers.DateTimeField()
    build = serializers.CharField()
    environment = serializers.CharField()
    evidence = EvidenceSerializer(many=True)


class FoundInSerializer(serializers.Serializer):
    run = serializers.CharField()
    run_no = serializers.IntegerField()
    case = serializers.CharField()
    case_title = serializers.CharField()
    result_id = serializers.UUIDField()


class MergedIntoSerializer(serializers.Serializer):
    display_id = serializers.CharField()
    title = serializers.CharField()


class RequirementRefSerializer(serializers.Serializer):
    display_id = serializers.CharField()
    title = serializers.CharField()


class DecisionSerializer(serializers.Serializer):
    decision = serializers.CharField()
    reason = serializers.CharField()
    by = serializers.CharField(allow_null=True)


class HistoryLineSerializer(serializers.Serializer):
    at = serializers.DateTimeField()
    actor = serializers.CharField()
    text = serializers.CharField()


class DefectActionsSerializer(serializers.Serializer):
    triage = serializers.BooleanField()
    edit = serializers.BooleanField()
    assign = serializers.BooleanField()
    set_status = serializers.ListField(child=serializers.ChoiceField(choices=TrackerStatus.choices))
    retest = serializers.BooleanField()
    decide = serializers.BooleanField()
    delete = serializers.BooleanField()


class RegionSerializer(serializers.Serializer):
    x = serializers.FloatField()
    y = serializers.FloatField()
    width = serializers.FloatField()
    height = serializers.FloatField()


class PointerSerializer(serializers.Serializer):
    evidence_id = serializers.UUIDField()
    label = serializers.CharField()  # type: ignore[assignment]  # a field named label
    region = RegionSerializer(allow_null=True)
    at_seconds = serializers.FloatField(allow_null=True)
    note = serializers.CharField(allow_blank=True)


class DuplicateSerializer(serializers.Serializer):
    display_id = serializers.CharField()
    title = serializers.CharField()


class PersonSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class TriageJobSerializer(serializers.Serializer):
    state = serializers.CharField()
    running = serializers.BooleanField()
    progress = serializers.CharField(allow_blank=True)
    error = serializers.CharField(allow_blank=True)


class TriageViewSerializer(serializers.Serializer):
    state = serializers.ChoiceField(choices=("waiting", "drafting", "drafted", "failed"))
    note = serializers.CharField()
    severity_suggestion = serializers.CharField(allow_blank=True)
    severity_reason = serializers.CharField(allow_blank=True)
    pointers = PointerSerializer(many=True)
    duplicates = DuplicateSerializer(many=True)
    suggested_assignee = PersonSerializer(allow_null=True)
    job = TriageJobSerializer(allow_null=True)
    source_document_id = serializers.UUIDField(allow_null=True)
    source_document_title = serializers.CharField(allow_blank=True)


class DefectDetailSerializer(DefectRowSerializer):
    steps = serializers.CharField(allow_blank=True)
    expected = serializers.CharField(allow_blank=True)
    actual = serializers.CharField(allow_blank=True)
    owner_id = serializers.UUIDField(allow_null=True)
    assignee_id = serializers.UUIDField(allow_null=True)
    assigned_at = serializers.DateTimeField(allow_null=True)
    area = serializers.CharField(allow_blank=True)
    origin = serializers.CharField()
    review_state = serializers.CharField()
    created_by = serializers.CharField(allow_null=True)
    fixed_at = serializers.DateTimeField(allow_null=True)
    fixed_by = serializers.CharField(allow_null=True)
    decision = DecisionSerializer(allow_null=True)
    found_in = FoundInSerializer(allow_null=True)
    requirements = RequirementRefSerializer(many=True)
    evidence = EvidenceSerializer(many=True)
    retests = RetestRowSerializer(many=True)
    history = HistoryLineSerializer(many=True)
    actions = DefectActionsSerializer()
    triage = TriageViewSerializer(allow_null=True)
    merged_into = MergedIntoSerializer(allow_null=True)


class DefectEditSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200, required=False)
    steps = serializers.CharField(max_length=10000, required=False, allow_blank=True)
    expected = serializers.CharField(max_length=5000, required=False, allow_blank=True)
    actual = serializers.CharField(max_length=5000, required=False, allow_blank=True)
    severity = serializers.ChoiceField(choices=Priority.choices, required=False)
    owner_id = serializers.UUIDField(required=False, allow_null=True)
    release = serializers.CharField(
        max_length=60, required=False, allow_null=True, allow_blank=True
    )
    area = serializers.CharField(max_length=80, required=False, allow_blank=True)


class AssignSerializer(serializers.Serializer):
    assignee_id = serializers.UUIDField(allow_null=True)


class DefectWriteSerializer(DefectEditSerializer):
    title = serializers.CharField(max_length=200)
    assignee_id = serializers.UUIDField(required=False, allow_null=True)
    # Where it was found is set once, when the defect is filed.
    found_in_result = serializers.UUIDField(required=False, allow_null=True)
    evidence_file_ids = serializers.ListField(
        child=serializers.UUIDField(), max_length=20, required=False
    )


class ReportBugSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=reporting.NOTE_MAX)
    evidence_file_ids = serializers.ListField(
        child=serializers.UUIDField(), min_length=1, max_length=reporting.FILES_MAX
    )
    release = serializers.CharField(
        max_length=60, required=False, allow_null=True, allow_blank=True
    )
    found_in_result = serializers.UUIDField(required=False, allow_null=True)


class TriageSerializer(serializers.Serializer):
    severity = serializers.ChoiceField(choices=Priority.choices)
    assignee_id = serializers.UUIDField(required=False, allow_null=True)
    title = serializers.CharField(max_length=200, required=False)
    steps = serializers.CharField(max_length=10000, required=False, allow_blank=True)
    expected = serializers.CharField(max_length=5000, required=False, allow_blank=True)
    actual = serializers.CharField(max_length=5000, required=False, allow_blank=True)
    area = serializers.CharField(max_length=80, required=False, allow_blank=True)


class DismissSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500)


class MergeImportedSerializer(serializers.Serializer):
    target = serializers.CharField(max_length=30)


class StatusChangeSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=TrackerStatus.choices)


class DecisionRequestSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=(QaStatus.WONT_FIX, QaStatus.DEFERRED))
    reason = serializers.CharField(max_length=2000, allow_blank=True)


class RetestSerializer(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=RetestOutcome.choices)
    evidence_file_ids = serializers.ListField(child=serializers.UUIDField(), max_length=20)
    build = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    environment = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=""
    )


# --- lookups ---------------------------------------------------------------------------------


def defect_or_404(project: Project, ident: str) -> Defect:
    """APIs accept the uuid, the number, or the display ID (DATA §4 rule 5)."""
    rows = Defect.objects.filter(project=project)
    try:
        return rows.get(pk=UUID(ident))
    except (ValueError, Defect.DoesNotExist):
        pass
    parsed = parse_display_id(ident)
    number = parsed.number if parsed and parsed.kind == CounterKind.DEFECT else None
    if number is None and ident.isdigit():
        number = int(ident)
    defect = rows.filter(display_no=number).first() if number else None
    if defect is None:
        raise NotFound()
    return defect


def _state(defect: Defect) -> dict:
    return {
        "display_id": queries.bug_id(defect),
        "tracker_status": defect.tracker_status,
        "qa_status": defect.qa_status,
        "shown_as": status.shown_as(defect),
    }


def member_on_project(project: Project, user_id, *, action: Action | None = None, what: str):
    """The user, if they are an active member who can see this project (and, given `action`,
    whose role allows it). Anyone else is a plain validation error: it names nobody."""
    member = (
        Membership.objects.filter(user_id=user_id, status=MembershipStatus.ACTIVE)
        .select_related("user")
        .first()
    )
    ok = (
        member is not None
        and visible_projects(Project.objects.filter(pk=project.pk), member).exists()
        and (action is None or can(member.role, action))
    )
    if not ok:
        raise ServiceError(f"Choose {what} who is on this project.")
    return member.user


def _references(request, project: Project, data: dict) -> dict:
    """Turn the people, release and result named in a request into records of this project.
    Anything that is not in the project is a plain validation error: it names nothing."""
    out: dict = {}
    if "owner_id" in data:
        owner = None
        if data["owner_id"] is not None:
            owner = member_on_project(project, data["owner_id"], what="an owner")
        out["owner"] = owner
    if data.get("assignee_id") is not None:
        out["assignee"] = member_on_project(
            project, data["assignee_id"], action=Action.SET_FIXED, what="a developer"
        )
    if "release" in data:
        release = None
        if data["release"]:
            release = Release.objects.filter(project=project, name=data["release"]).first()
            if release is None:
                raise ServiceError("That release is not in this project.")
        out["release"] = release
    if data.get("found_in_result") is not None:
        result = (
            CaseResult.objects.filter(pk=data["found_in_result"], run__project=project)
            .select_related("run__release")
            .first()
        )
        if result is None:
            raise ServiceError("That result is not in this project.")
        out["found_in_result"] = result
    return out


def _detail(request, defect: Defect) -> Response:
    defect = Defect.objects.select_related(
        "owner",
        "assignee",
        "release",
        "created_by",
        "fixed_by",
        "decided_by",
        "merged_into",
        "found_in_result__run",
        "found_in_result__case_revision__test_case",
    ).get(pk=defect.pk)
    data = queries.detail(defect, request._request.membership)
    return Response(DefectDetailSerializer(data).data)


# --- views -----------------------------------------------------------------------------------


@extend_schema(
    parameters=[
        OpenApiParameter("state", str, enum=list(queries.STATES)),
        OpenApiParameter("severity", str, enum=Priority.values),
        OpenApiParameter("release", str),
        OpenApiParameter("q", str, description="Part of the title, or a BUG number"),
        *PAGE_PARAMETERS,
    ],
    request=DefectWriteSerializer,
    responses={200: DefectRowSerializer(many=True), 201: DefectDetailSerializer},
)
@api_view(["GET", "POST"])
@permission_classes(
    [*requires({"GET": Action.VIEW, "POST": Action.FILE_DEFECT}), flag_required("def")]
)
def defects(request, key: str):
    """GET: the project's defects, open work first. POST: file a defect (FR-DEF-01)."""
    project = project_or_404(request, key)
    if request.method == "GET":
        params = request.query_params
        rows = queries.defect_list(
            project,
            state=params.get("state", ""),
            severity=params.get("severity", ""),
            release=params.get("release", ""),
            q=params.get("q", ""),
        )
        page = Page(request)
        found = [queries.list_row(d) for d in page.take(rows)]
        return page.response(DefectRowSerializer(found, many=True).data)
    body = DefectWriteSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data

    def create() -> Defect:
        refs = _references(request, project, data)
        return status.create_defect(
            project,
            request.user,
            title=data["title"],
            steps=data.get("steps", ""),
            expected=data.get("expected", ""),
            actual=data.get("actual", ""),
            severity=data.get("severity", Priority.MEDIUM),
            evidence_file_ids=data.get("evidence_file_ids", []),
            area=data.get("area", ""),
            **refs,
        )

    response = _detail(request, _run(create))
    response.status_code = 201
    return response


@extend_schema(request=DefectEditSerializer, responses={200: DefectDetailSerializer, 204: None})
@api_view(["GET", "PATCH", "DELETE"])
@permission_classes(
    [
        *requires(
            {
                "GET": Action.VIEW,
                "PATCH": Action.FILE_DEFECT,
                # The people who see the trash, so whoever deletes a defect can restore it.
                "DELETE": Action.MANAGE_MEMBERS,
            }
        ),
        flag_required("def"),
    ]
)
def defect_detail(request, key: str, defect_id: str):
    """GET: one defect with its retests, evidence and history. PATCH: edit its own fields.
    DELETE: move it to the trash, where it can be restored for 30 days."""
    project = project_or_404(request, key)
    defect = defect_or_404(project, defect_id)
    if request.method == "DELETE":
        _run(status.delete_defect, defect, request.user)
        return Response(status=204)
    if request.method == "PATCH":
        body = DefectEditSerializer(data=request.data, partial=True)
        body.is_valid(raise_exception=True)
        data = body.validated_data

        def edit() -> Defect:
            changes = {
                k: v
                for k, v in data.items()
                if k in ("title", "steps", "expected", "actual", "severity", "area")
            }
            changes.update(_references(request, project, data))
            return status.update_defect(defect, request.user, **changes)

        defect = _run(edit)
    return _detail(request, defect)


@extend_schema(request=StatusChangeSerializer, responses=DefectStateSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.SET_FIXED), flag_required("def")])
def set_status(request, key: str, defect_id: str):
    """Set the tracker status: open, in progress, fixed or closed (FR-DEF-02, FR-DEF-05)."""
    defect = defect_or_404(project_or_404(request, key), defect_id)
    body = StatusChangeSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    defect = _run(status.set_tracker_status, defect, request.user, body.validated_data["status"])
    return Response(_state(defect))


@extend_schema(request=None, responses=DefectStateSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.SET_FIXED), flag_required("def")])
def mark_fixed(request, key: str, defect_id: str):
    """Set the defect to Fixed (FR-DEF-02). It moves to Needs retest."""
    defect = defect_or_404(project_or_404(request, key), defect_id)
    defect = _run(status.set_tracker_status, defect, request.user, TrackerStatus.FIXED)
    return Response(_state(defect))


@extend_schema(request=DecisionRequestSerializer, responses=DefectStateSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.APPROVE_WONTFIX), flag_required("def")])
def decision(request, key: str, defect_id: str):
    """Won't fix or Deferred, with a reason; the approver is recorded (FR-DEF-04)."""
    defect = defect_or_404(project_or_404(request, key), defect_id)
    body = DecisionRequestSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data
    defect = _run(status.decide, defect, request.user, data["decision"], data["reason"])
    return Response(_state(defect))


@extend_schema(request=RetestSerializer, responses={201: DefectStateSerializer})
@api_view(["POST"])
@permission_classes([*requires(Action.MARK_VERIFIED), flag_required("def")])
def retests(request, key: str, defect_id: str):
    """Record a retest with evidence (FR-DEF-03). Passed: Verified. Failed: Retest failed,
    and the tracker status goes back to Open."""
    defect = defect_or_404(project_or_404(request, key), defect_id)
    body = RetestSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data
    _run(
        status.record_retest,
        defect,
        request.user,
        outcome=data["outcome"],
        evidence_file_ids=data["evidence_file_ids"],
        build=data["build"],
        environment=data["environment"],
    )
    defect.refresh_from_db()
    return Response(_state(defect), status=201)


@extend_schema(request=AssignSerializer, responses=DefectDetailSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.ASSIGN), flag_required("def")])
def assign(request, key: str, defect_id: str):
    """Assign the defect to a developer, or clear the assignee (FR-DEF-06)."""
    project = project_or_404(request, key)
    defect = defect_or_404(project, defect_id)
    body = AssignSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    user_id = body.validated_data["assignee_id"]

    def change() -> Defect:
        assignee = (
            member_on_project(project, user_id, action=Action.SET_FIXED, what="a developer")
            if user_id
            else None
        )
        return status.assign_defect(defect, request.user, assignee)

    return _detail(request, _run(change))


@extend_schema(request=ReportBugSerializer, responses={201: DefectDetailSerializer})
@api_view(["POST"])
@permission_classes([*requires(Action.FILE_DEFECT), flag_required("def")])
def report(request, key: str):
    """Report a bug from screenshots or a screen recording and a note (FR-DEF-07). It is filed
    at once as Needs triage and the AI writes it up; it counts nowhere until triaged."""
    project = project_or_404(request, key)
    body = ReportBugSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = body.validated_data

    def create() -> Defect:
        refs = _references(request, project, data)
        return reporting.report_bug(
            project,
            request.user,
            note=data["note"],
            evidence_file_ids=data["evidence_file_ids"],
            release=refs.get("release"),
            found_in_result=refs.get("found_in_result"),
        )

    response = _detail(request, _run(create))
    response.status_code = 201
    return response


@extend_schema(request=TriageSerializer, responses=DefectDetailSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.FILE_DEFECT), flag_required("def")])
def triage(request, key: str, defect_id: str):
    """Confirm a bug in Needs triage (FR-DEF-08): its fields, its severity and, for a lead or
    project manager, its developer. From then on it counts, and the developer is told."""
    project = project_or_404(request, key)
    defect = defect_or_404(project, defect_id)
    body = TriageSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    data = dict(body.validated_data)
    user_id = data.pop("assignee_id", None)
    severity = data.pop("severity")

    def confirm() -> Defect:
        assignee = None
        if user_id:
            if not can(request._request.membership.role, Action.ASSIGN):
                raise ServiceError(
                    "A QA lead or project manager chooses the developer. Triage it without one."
                )
            assignee = member_on_project(
                project, user_id, action=Action.SET_FIXED, what="a developer"
            )
        return reporting.triage(defect, request.user, severity=severity, assignee=assignee, **data)

    return _detail(request, _run(confirm))


@extend_schema(request=DismissSerializer, responses=DefectDetailSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.FILE_DEFECT), flag_required("def")])
def dismiss(request, key: str, defect_id: str):
    """Not a bug, or the same as another: the report is kept, marked as dismissed."""
    defect = defect_or_404(project_or_404(request, key), defect_id)
    body = DismissSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    reason = body.validated_data["reason"]
    return _detail(request, _run(reporting.dismiss, defect, request.user, reason))


@extend_schema(request=MergeImportedSerializer, responses=DefectDetailSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.FILE_DEFECT), flag_required("def")])
def merge_imported(request, key: str, defect_id: str):
    """Merge a report-import draft into an open defect; preserve both audit records."""
    project = project_or_404(request, key)
    draft = defect_or_404(project, defect_id)
    body = MergeImportedSerializer(data=request.data)
    body.is_valid(raise_exception=True)
    target = defect_or_404(project, body.validated_data["target"])
    merged = _run(reporting.merge_imported_defect, draft, target, request.user)
    return _detail(request, merged)


@extend_schema(request=None, responses=DefectDetailSerializer)
@api_view(["POST"])
@permission_classes([*requires(Action.FILE_DEFECT), flag_required("def")])
def write_up(request, key: str, defect_id: str):
    """Ask the AI to write up a bug in Needs triage again, after it could not."""
    defect = defect_or_404(project_or_404(request, key), defect_id)

    def again() -> Defect:
        if defect.review_state != ReviewState.DRAFT or not defect.reporter_note:
            raise ServiceError("Only a bug waiting for triage can be written up again.")
        reporting.start_drafting(defect, request.user)
        return defect

    return _detail(request, _run(again))
