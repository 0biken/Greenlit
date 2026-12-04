"""Release, run, result and evidence rules (M4-01, M4-02, M4-03, M4-05 core).

The run screen and its API arrive with the rest of M4; retests and sign-off use these.
"""

from collections.abc import Iterable
from datetime import date, timedelta
from uuid import UUID

from django.db import transaction
from django.db.models import Exists, OuterRef
from django.utils import timezone

from apps.core import audit
from apps.core.models import CounterKind, Project
from apps.core.numbering import next_number
from apps.core.services import ServiceError
from apps.files.models import FileState, StoredFile
from apps.plans.models import PlanVersion, PlanVersionCase, VersionState
from apps.runs.models import (
    CaseResult,
    Evidence,
    EvidenceLink,
    EvidenceTarget,
    Outcome,
    Release,
    ReleaseState,
    RunState,
    TestRun,
)


def create_release(
    project: Project, actor, *, name: str, target_date: date | None = None
) -> Release:
    name = name.strip()
    if not name:
        raise ServiceError("Give the release a name, such as 2.4.1.")
    if Release.objects.filter(project=project, name=name).exists():
        raise ServiceError(f"Release {name} already exists in this project.")
    with transaction.atomic():
        release = Release.objects.create(
            org_id=project.org_id,
            project=project,
            name=name,
            target_date=target_date,
            created_by=actor,
        )
        audit.record("release.created", "release", release.pk, actor=actor, after={"name": name})
    return release


def update_release(release: Release, actor, *, target_date=..., name: str | None = None) -> Release:
    """Change a release's deadline or name (FR-RPT-05). A signed-off or cancelled release is
    settled, so it keeps both. Pass `target_date=None` to clear the deadline."""
    if release.state != ReleaseState.OPEN:
        raise ServiceError(f"Release {release.name} is not open, so it cannot be changed.")
    before = {
        "name": release.name,
        "due": str(release.target_date) if release.target_date else None,
    }
    if name is not None:
        name = name.strip()
        if not name:
            raise ServiceError("Give the release a name, such as 2.4.1.")
        taken = Release.objects.filter(project=release.project, name=name).exclude(pk=release.pk)
        if taken.exists():
            raise ServiceError(f"Release {name} already exists in this project.")
        release.name = name
    if target_date is not ...:
        release.target_date = target_date
    after = {"name": release.name, "due": str(release.target_date) if release.target_date else None}
    if after == before:
        return release
    with transaction.atomic():
        release.save(update_fields=["name", "target_date", "updated_at"])
        audit.record(
            "release.updated", "release", release.pk, actor=actor, before=before, after=after
        )
    return release


def start_run(
    release: Release,
    plan_version: PlanVersion,
    actor,
    *,
    build: str = "",
    environment: str = "",
    regression_only: bool = False,
) -> TestRun:
    """A run is fixed to one published plan version for life; every case starts Not run.

    `regression_only` runs just the cases marked Regression, as a Live project does on each
    release (FR-ORG-05)."""
    if plan_version.state == VersionState.DRAFT:
        raise ServiceError("Runs use a published plan version, not a draft.")
    if plan_version.plan.project_id != release.project_id:
        raise ServiceError("The plan and the release belong to different projects.")
    if release.state != ReleaseState.OPEN:
        raise ServiceError(f"Release {release.name} is not open, so it takes no new runs.")
    with transaction.atomic():
        run = TestRun.objects.create(
            org_id=release.org_id,
            project_id=release.project_id,
            display_no=next_number(release.project_id, release.org_id, CounterKind.TEST_RUN),
            release=release,
            plan_version=plan_version,
            build=build,
            environment=environment,
            created_by=actor,
        )
        pointers = PlanVersionCase.objects.filter(plan_version=plan_version)
        if regression_only:
            pointers = pointers.filter(case_revision__regression=True)
            if not pointers.exists():
                raise ServiceError("This plan version has no cases marked Regression.")
        revisions = pointers.order_by("position").values_list("case_revision_id", flat=True)
        # One insert for the whole plan. Each result is a microsecond after the one before, so
        # ordering by `created_at` still gives the plan's order.
        CaseResult.objects.bulk_create(
            CaseResult(
                org_id=release.org_id,
                run=run,
                case_revision_id=revision_id,
                created_at=run.created_at + timedelta(microseconds=position),
            )
            for position, revision_id in enumerate(revisions, start=1)
        )
        audit.record(
            "run.started",
            "test_run",
            run.pk,
            actor=actor,
            after={"release": release.name, "regression_only": regression_only},
        )
    return run


def _locked(run: TestRun) -> TestRun:
    """The run as it is now, held until the transaction ends. Recording a result and completing
    the run both take this first, so neither can slip past the other's check."""
    return TestRun.objects.select_for_update().get(pk=run.pk)


def record_result(result: CaseResult, actor, outcome: str, note: str = "") -> CaseResult:
    """Save a result at once; latest write wins and the old outcome goes to the audit log."""
    if outcome not in Outcome.values:
        raise ServiceError("Choose Passed, Failed, Blocked or Not run.")
    with transaction.atomic():
        if _locked(result.run).state == RunState.COMPLETE:
            raise ServiceError(
                "This run is complete, so its results can no longer change.", code="complete"
            )
        if result.outcome == outcome and result.note == note:
            return result  # a retried save: nothing to do, nothing to audit
        before = result.outcome
        result.outcome = outcome
        result.note = note
        result.recorded_by = actor
        result.recorded_at = timezone.now()
        result.save(update_fields=["outcome", "note", "recorded_by", "recorded_at", "updated_at"])
        audit.record(
            "result.recorded",
            "case_result",
            result.pk,
            actor=actor,
            before={"outcome": before},
            after={"outcome": outcome},
        )
    return result


# Files still being scanned can be linked; files found unsafe or of the wrong type cannot.
LINKABLE_FILE_STATES = (FileState.PENDING, FileState.SCANNING, FileState.AVAILABLE)


def attach_evidence(
    project: Project,
    actor,
    file_ids: Iterable[UUID],
    targets: Iterable[tuple[str, UUID]],
    *,
    environment: str = "",
) -> list[Evidence]:
    """Turn uploaded files into evidence (EV-nnnn) and link each to every target."""
    file_ids = list(dict.fromkeys(file_ids))
    files = {f.pk: f for f in StoredFile.objects.filter(project=project, pk__in=file_ids)}
    if not file_ids or len(files) != len(file_ids):
        raise ServiceError("Attach evidence: a screenshot, recording or log.", code="evidence")
    if any(f.state not in LINKABLE_FILE_STATES for f in files.values()):
        raise ServiceError("One of the files was refused. Upload it again or choose another.")
    targets = list(targets)
    if any(kind not in EvidenceTarget.values for kind, _ in targets):
        raise ServiceError("Evidence can support results, runs, defects and retests.")
    created: list[Evidence] = []
    with transaction.atomic():
        for file_id in file_ids:
            stored = files[file_id]
            evidence = Evidence.objects.create(
                org_id=project.org_id,
                project=project,
                display_no=next_number(project.pk, project.org_id, CounterKind.EVIDENCE),
                file=stored,
                mime=stored.declared_mime,
                size_bytes=stored.size_bytes,
                sha256=stored.sha256,
                environment=environment,
                created_by=actor,
            )
            for kind, target_id in targets:
                EvidenceLink.objects.create(
                    org_id=project.org_id, evidence=evidence, target_type=kind, target_id=target_id
                )
            audit.record(
                "evidence.attached",
                "evidence",
                evidence.pk,
                actor=actor,
                after={"targets": [f"{k}:{t}" for k, t in targets]},
            )
            created.append(evidence)
    return created


def cancel_release(release: Release, actor) -> Release:
    if release.state == ReleaseState.SIGNED_OFF:
        raise ServiceError("A signed-off release cannot be cancelled.", code="conflict")
    if release.state == ReleaseState.CANCELLED:
        return release
    with transaction.atomic():
        release.state = ReleaseState.CANCELLED
        release.save(update_fields=["state", "updated_at"])
        audit.record(
            "release.cancelled",
            "release",
            release.pk,
            actor=actor,
            before={"state": ReleaseState.OPEN},
            after={"state": ReleaseState.CANCELLED},
        )
    return release


def failures_missing_evidence(run: TestRun) -> list[CaseResult]:
    """Failed results of this run with no usable evidence attached (FR-RUN-05). A file the
    scan refused (unsafe, or not a type evidence accepts) does not count."""
    linked = EvidenceLink.objects.filter(
        target_type=EvidenceTarget.CASE_RESULT,
        target_id=OuterRef("pk"),
        evidence__file__state__in=LINKABLE_FILE_STATES,
    )
    return list(
        CaseResult.objects.filter(run=run, outcome=Outcome.FAILED)
        .filter(~Exists(linked))
        .select_related("case_revision__test_case")
        .order_by("created_at")
    )


class RunIncomplete(ServiceError):
    """The run cannot be completed yet; `missing` are the failed results without evidence."""

    def __init__(self, missing: list[CaseResult]):
        n = len(missing)
        super().__init__(
            f"{n} failed {'result has' if n == 1 else 'results have'} no evidence. "
            "Attach evidence to each before completing the run.",
            code="evidence",
        )
        self.missing = missing


def complete_run(run: TestRun, actor) -> TestRun:
    """A run cannot be marked complete while failed cases have no evidence (FR-RUN-05)."""
    with transaction.atomic():
        if _locked(run).state == RunState.COMPLETE:
            run.state = RunState.COMPLETE
            return run
        missing = failures_missing_evidence(run)
        if missing:
            raise RunIncomplete(missing)
        run.state = RunState.COMPLETE
        run.save(update_fields=["state", "updated_at"])
        audit.record(
            "run.completed",
            "test_run",
            run.pk,
            actor=actor,
            before={"state": RunState.IN_PROGRESS},
            after={"state": RunState.COMPLETE},
        )
    return run
