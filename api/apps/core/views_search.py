"""Org-scoped global search across projects visible to the caller (M9-01)."""

import re

from django.db.models import OuterRef, Q, Subquery
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.changes.models import ChangeRequest
from apps.core.models import Project
from apps.core.policy import Action, requires, visible_projects
from apps.defects.models import Defect
from apps.plans.models import CaseRevision, TestCase
from apps.requirements.models import Requirement
from apps.runs.models import Release

_DISPLAY_ID = re.compile(r"^(?:BUG|REQ|TC|CR)-0*(\d+)$", re.IGNORECASE)
MAX_RESULTS = 25


class SearchResultSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=["defect", "requirement", "case", "release", "change"])
    display_id = serializers.CharField()
    title = serializers.CharField()
    project_key = serializers.CharField()
    url = serializers.CharField()


def _numeric_query(raw: str) -> int | None:
    match = _DISPLAY_ID.match(raw)
    if match:
        return int(match.group(1))
    if raw.isdigit():
        return int(raw)
    return None


@extend_schema(
    parameters=[
        OpenApiParameter(name="q", type=str, location=OpenApiParameter.QUERY, required=False)
    ],
    responses=SearchResultSerializer(many=True),
)
@api_view(["GET"])
@permission_classes(requires(Action.VIEW))
def search(request):
    """Search requirements, test cases, defects, releases, and change requests in this org."""
    query = (request.query_params.get("q") or "").strip()
    if len(query) < 2:
        return Response([])

    projects = list(visible_projects(Project.objects.all(), request._request.membership))
    if not projects:
        return Response([])
    project_ids = [p.pk for p in projects]
    key_by_id = {p.pk: p.key for p in projects}
    num = _numeric_query(query)

    results: list[dict] = []

    # 1. Defects
    defect_q = Q(title__icontains=query) | Q(area__icontains=query) | Q(actual__icontains=query)
    if num is not None:
        defect_q |= Q(display_no=num)
    for d in (
        Defect.objects.filter(project_id__in=project_ids)
        .filter(defect_q)
        .order_by("-updated_at")[:8]
    ):
        key = key_by_id[d.project_id]
        results.append(
            {
                "kind": "defect",
                "display_id": f"BUG-{d.display_no}",
                "title": d.title,
                "project_key": key,
                "url": f"/{key.lower()}/bugs/{d.display_no}",
            }
        )

    # 2. Requirements
    req_q = Q(title__icontains=query) | Q(text__icontains=query)
    if num is not None:
        req_q |= Q(display_no=num)
    for r in (
        Requirement.objects.filter(project_id__in=project_ids)
        .filter(req_q)
        .order_by("-updated_at")[:6]
    ):
        key = key_by_id[r.project_id]
        results.append(
            {
                "kind": "requirement",
                "display_id": f"REQ-{r.display_no}",
                "title": r.title,
                "project_key": key,
                "url": f"/{key.lower()}/requirements/{r.display_no}",
            }
        )

    # 3. Test cases, by the title they have now: the one the result shows
    newest = CaseRevision.objects.filter(test_case=OuterRef("pk")).order_by("-rev_no")
    case_q = Q(latest_title__icontains=query)
    if num is not None:
        case_q |= Q(display_no=num)
    for c in (
        TestCase.objects.filter(project_id__in=project_ids)
        .annotate(latest_title=Subquery(newest.values("title")[:1]))
        .filter(case_q)
        .order_by("-updated_at")[:6]
    ):
        key = key_by_id[c.project_id]
        results.append(
            {
                "kind": "case",
                "display_id": f"TC-{c.display_no:04d}",
                "title": c.latest_title or f"TC-{c.display_no:04d}",
                "project_key": key,
                "url": f"/{key.lower()}/cases/{c.display_no}",
            }
        )

    # 4. Change requests
    cr_q = Q(title__icontains=query) | Q(description__icontains=query)
    if num is not None:
        cr_q |= Q(display_no=num)
    for cr in (
        ChangeRequest.objects.filter(project_id__in=project_ids)
        .filter(cr_q)
        .order_by("-updated_at")[:5]
    ):
        key = key_by_id[cr.project_id]
        results.append(
            {
                "kind": "change",
                "display_id": f"CR-{cr.display_no}",
                "title": cr.title,
                "project_key": key,
                "url": f"/{key.lower()}/changes",
            }
        )

    # 5. Releases
    for rel in Release.objects.filter(project_id__in=project_ids, name__icontains=query).order_by(
        "-created_at"
    )[:5]:
        key = key_by_id[rel.project_id]
        results.append(
            {
                "kind": "release",
                "display_id": rel.name,
                "title": f"Release {rel.name}",
                "project_key": key,
                "url": f"/{key.lower()}/releases/{rel.name}",
            }
        )

    return Response(SearchResultSerializer(results[:MAX_RESULTS], many=True).data)
