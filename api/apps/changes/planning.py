"""What F7 is told about a project: its accepted requirements and current cases, by display ID.
Only these IDs may appear in tasks and impact (FR-CHG-02)."""

from apps.core.choices import ReviewState
from apps.core.models import CounterKind, Project
from apps.core.numbering import format_display_id
from apps.plans.models import TestCase
from apps.requirements.models import Requirement

RECORDS_MAX = 400


def project_records(project: Project) -> list[dict]:
    requirements = Requirement.objects.filter(
        project=project, review_state=ReviewState.ACCEPTED
    ).order_by("display_no")[:RECORDS_MAX]
    cases = TestCase.objects.filter(project=project, retired_at__isnull=True).order_by(
        "display_no"
    )[:RECORDS_MAX]
    out = [
        {"display_id": format_display_id(CounterKind.REQUIREMENT, r.display_no), "title": r.title}
        for r in requirements
    ]
    for case in cases:
        title = case_title(case)
        if title:
            out.append(
                {
                    "display_id": format_display_id(CounterKind.TEST_CASE, case.display_no),
                    "title": title,
                }
            )
    return out


def case_title(case: TestCase) -> str:
    """The title of the case's latest accepted revision; "" for a case only ever drafted."""
    revision = case.revisions.filter(review_state=ReviewState.ACCEPTED).order_by("-rev_no").first()
    return revision.title if revision is not None else ""


def known_ids(project: Project) -> set[str]:
    return {r["display_id"] for r in project_records(project)}
