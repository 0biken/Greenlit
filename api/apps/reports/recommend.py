"""What to do next, computed from the records (FR-RPT-06, AI F8).

Every item comes from data Greenlit holds: readiness blockers, the deadline, bugs waiting for
triage, stale cases, requirements without tests, screens without cases, open change-request
tasks, and the gaps lists the AI left when it read a source. The AI may summarise these items
(F8) but never adds to them. Order: blockers to readiness first, then deadline risk, then
coverage gaps.
"""

from dataclasses import asdict, dataclass, field
from datetime import datetime

from django.db.models import QuerySet
from django.utils import timezone

from apps.ai.models import AiCall, CallOutcome
from apps.core.choices import Origin, ReviewState
from apps.core.models import CounterKind, Project
from apps.core.numbering import format_display_id
from apps.defects.models import Defect
from apps.inbox.derived import stale, uncovered
from apps.reports.facts import Facts, build_facts
from apps.runs.models import Release, ReleaseState

BLOCKER_TEXT = {
    "closed_failed_retest": "{id} was closed although its last retest failed. Reopen or retest it.",
    "open_critical": "{id} is a critical defect that is still open.",
    "needs_retest": "{id} is fixed and waiting for a retest.",
    "unfiled_failure": "{id} failed and has no defect filed. File one, or rerun it.",
    "uncovered_critical": "{id} is a critical requirement with no test case. Add one.",
}
BLOCKER_ACTION = {
    "closed_failed_retest": "retest",
    "open_critical": "open",
    "needs_retest": "retest",
    "unfiled_failure": "file_defect",
    "uncovered_critical": "add_case",
}
DEADLINE_DAYS = 7  # a release due within this many days while not ready is a risk


@dataclass
class Recommendation:
    kind: str
    rank: int  # 1 blockers, 2 deadline, 3 triage, 4 coverage, 5 AI gaps
    text: str
    action: str
    refs: list[str] = field(default_factory=list)
    release: str | None = None


def _blockers(facts: Facts) -> list[Recommendation]:
    return [
        Recommendation(
            kind=b.type,
            rank=1,
            text=BLOCKER_TEXT[b.type].format(id=b.display_id) + f" ({b.title})",
            action=BLOCKER_ACTION[b.type],
            refs=[b.display_id],
            release=facts.release,
        )
        for b in facts.blockers
    ]


def _deadline(facts: Facts) -> list[Recommendation]:
    if facts.days_left is None or facts.readiness == "ready" or facts.days_left > DEADLINE_DAYS:
        return []
    n = len(facts.blockers)
    when = (
        "is past its deadline"
        if facts.days_left < 0
        else "is due today"
        if facts.days_left == 0
        else f"is due in {facts.days_left} {'day' if facts.days_left == 1 else 'days'}"
    )
    return [
        Recommendation(
            kind="deadline",
            rank=2,
            text=f"Release {facts.release} {when} with {n} {'blocker' if n == 1 else 'blockers'}"
            " left. Clear the blockers or move the date.",
            action="open",
            refs=[b.display_id for b in facts.blockers][:5],
            release=facts.release,
        )
    ]


def _triage(projects: QuerySet[Project]) -> list[Recommendation]:
    rows = Defect.objects.filter(
        project__in=projects, review_state=ReviewState.DRAFT, origin=Origin.AI
    ).order_by("created_at")
    return [
        Recommendation(
            kind="needs_triage",
            rank=3,
            text=f"{format_display_id(CounterKind.DEFECT, d.display_no)} was filed from evidence "
            f"and waits for triage: {d.title}. Confirm its severity and developer.",
            action="triage",
            refs=[format_display_id(CounterKind.DEFECT, d.display_no)],
        )
        for d in rows[:20]
    ]


def _coverage(projects: QuerySet[Project], now: datetime) -> list[Recommendation]:
    out = [
        Recommendation(
            kind="uncovered",
            rank=4,
            text=f"{i.display_id} has no test case yet: {i.title}.",
            action="add_case",
            refs=[i.display_id],
        )
        for i in uncovered(projects)
    ]
    for i in stale(projects, now):
        reason = (
            "its requirement changed since it was written"
            if i.extra.get("requirement_changed")
            else "it has not passed or failed for a while"
        )
        out.append(
            Recommendation(
                kind="stale",
                rank=4,
                text=f"{i.display_id} is stale: {reason}. Review it and run it again.",
                action="run",
                refs=[i.display_id],
            )
        )
    return out


def _gaps(project: Project) -> list[Recommendation]:
    """The gaps the AI listed for the project's sources: what the documents do not say."""
    from apps.sources.models import SourceDocument

    sources = SourceDocument.objects.filter(project=project).values_list("id", flat=True)
    calls = AiCall.objects.filter(
        source_id__in=list(sources), outcome__in=(CallOutcome.OK, CallOutcome.REUSED)
    ).order_by("-created_at")[:20]
    seen: set[str] = set()
    out = []
    for call in calls:
        for gap in call.gaps or []:
            text = str(gap).strip()
            if text and text not in seen:
                seen.add(text)
                out.append(
                    Recommendation(
                        kind="gap",
                        rank=5,
                        text=f"Ask the product owner: {text}",
                        action="open",
                    )
                )
    return out[:10]


def _extra(projects: QuerySet[Project]) -> list[Recommendation]:
    """Items from later modules (screens without cases, change-request tasks). Each module
    registers a function here so this file does not depend on it."""
    out: list[Recommendation] = []
    for provider in EXTRA_PROVIDERS:
        out.extend(provider(projects))
    return out


EXTRA_PROVIDERS: list = []


def for_release(release: Release, facts: Facts | None = None) -> list[dict]:
    facts = facts or build_facts(release)
    projects = Project.objects.filter(pk=release.project_id)
    items = [
        *_blockers(facts),
        *_deadline(facts),
        *_triage(projects),
        *_extra(projects),
        *_gaps(release.project),
    ]
    items.sort(key=lambda r: r.rank)
    return [asdict(r) for r in items]


def for_project(project: Project) -> list[dict]:
    """Across the project: the open releases' blockers and deadlines, then everything else."""
    now = timezone.now()
    projects = Project.objects.filter(pk=project.pk)
    items: list[Recommendation] = []
    for release in Release.objects.filter(project=project, state=ReleaseState.OPEN).order_by(
        "target_date"
    )[:3]:
        facts = build_facts(release)
        items += _blockers(facts) + _deadline(facts)
    items += _triage(projects) + _extra(projects) + _coverage(projects, now) + _gaps(project)
    items.sort(key=lambda r: r.rank)
    return [asdict(r) for r in items[:50]]
