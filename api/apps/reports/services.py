"""Release report and sign-off (M8-01, M8-02, M8-04 to M8-06, FR-RPT-07).

Every report is in the `release_report` template's shape (apps.reports.templates). Until
someone drafts one with AI (F5) or edits it, the report is written by Greenlit from the facts,
line by line, each line naming the records it came from, and computed whenever it is read. A
drafted or edited report is stored as the release's one draft `Report`; signing off freezes
that row (the database refuses later changes). A draft whose facts have changed since it was
written cannot be signed: the person redrafts or discards it first.
"""

import hashlib
import json

from django.db import transaction
from django.utils import timezone

from apps.core import audit
from apps.core.models import CounterKind, Membership
from apps.core.numbering import format_display_id, next_number
from apps.core.policy import Action, can
from apps.core.services import ServiceError
from apps.reports.facts import Facts, build_facts
from apps.reports.models import Readiness, Report, ReportState, SignOff
from apps.reports.templates import RELEASE_REPORT, by_key, document
from apps.runs.models import Release, ReleaseState


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def facts_hash(facts: Facts) -> str:
    """What a draft was written from. Days left changes every day without anything happening,
    so it is left out; the deadline itself is in."""
    data = facts.as_dict()
    data.pop("days_left", None)
    return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


def report_body(facts: Facts, recommendations: list[dict] | None = None) -> dict:
    """A plain report: summary, results by area, open defects, risks, what to do next. No
    adjectives, no recommendation to ship (AI §3 F5 rules apply to this version too)."""
    cov = facts.coverage
    n = len(facts.blockers)
    readiness_line = (
        "Ready. Every blocker is resolved."
        if facts.readiness == "ready"
        else f"Not ready yet. {_plural(n, 'blocker remains', 'blockers remain')}."
    )
    summary = (
        f"{cov.verified_pct}% of requirements are verified with evidence "
        f"({cov.verified} of {cov.total_requirements}). {readiness_line}"
    )

    results = []
    for run in facts.runs:
        text = f"{run.plan}: {run.passed} of {run.total} cases passed in {run.display_id}"
        if run.failed:
            text += f"; {run.failed} failed"
            if run.failed_filed == run.failed:
                text += " and was filed" if run.failed == 1 else " and were filed"
            else:
                text += f", {run.failed_filed} filed"
        if run.blocked:
            text += f"; {run.blocked} blocked"
        if run.not_run:
            text += f"; {run.not_run} not run"
        results.append({"text": text + ".", "refs": [run.display_id, *run.filed_defects]})

    open_lines = [
        {"text": f"{d['display_id']}: {d['title']} ({d['severity']}).", "refs": [d["display_id"]]}
        for d in facts.open_defects
    ]
    risk_lines = [
        {
            "text": (
                f"{r['display_id']} has an open change task: {r['title']}."
                if r.get("kind") == "change_task"
                else f"{r['display_id']} has no test case yet: {r['title']}."
            ),
            "refs": [r["display_id"]],
        }
        for r in facts.risks
    ]
    if facts.days_left is not None and facts.readiness != "ready" and facts.days_left <= 7:
        when = (
            f"{-facts.days_left} days past its deadline"
            if facts.days_left < 0
            else f"due in {facts.days_left} days"
        )
        risk_lines.append(
            {
                "text": f"Release {facts.release} is {when} with "
                f"{_plural(n, 'blocker', 'blockers')} left.",
                "refs": [b.display_id for b in facts.blockers][:5],
            }
        )
    next_lines = [
        {"text": r["text"], "refs": r["refs"]} for r in (recommendations or []) if r["rank"] <= 3
    ][:8]
    body = document(
        RELEASE_REPORT,
        summary,
        {
            "results": results,
            "open_defects": open_lines,
            "risks": risk_lines,
            "recommendations": next_lines,
        },
    )
    return {**body, "facts": facts.as_dict()}


# --- the stored draft ------------------------------------------------------------------------


def current_draft(release: Release) -> Report | None:
    return release.reports.filter(state=ReportState.DRAFT).order_by("-created_at").first()


def save_draft(
    release: Release, actor, body: dict, *, facts: Facts, origin: str, call_id=None
) -> Report:
    """Store `body` as the release's one draft, replacing any earlier one."""
    with transaction.atomic():
        draft = current_draft(release)
        if draft is None:
            draft = Report(
                org_id=release.org_id,
                project_id=release.project_id,
                release=release,
                display_no=next_number(release.project_id, release.org_id, CounterKind.REPORT),
                state=ReportState.DRAFT,
                created_by=actor,
            )
        draft.body = {**body, "facts": facts.as_dict()}
        draft.template = RELEASE_REPORT.key
        draft.facts_hash = facts_hash(facts)
        draft.origin = origin
        draft.call_id = call_id
        draft.save()
        audit.record(
            "report.drafted",
            "report",
            draft.pk,
            actor=actor,
            after={"origin": origin, "release": release.name},
        )
    return draft


def edit_draft(release: Release, actor, *, summary: str, sections: dict[str, list[dict]]) -> Report:
    """A person's edit of the report text (M8-05). The words are theirs; the record IDs each
    line cites must still be records in this release's facts, so every claim stays traceable."""
    from apps.ai.checks import known_values

    if release.state != ReleaseState.OPEN:
        raise ServiceError(f"Release {release.name} is not open, so its report is settled.")
    facts = build_facts(release)
    ids, _ = known_values(facts.as_dict())
    for lines in sections.values():
        for line in lines:
            unknown = set(line.get("refs", [])) - ids
            if unknown:
                raise ServiceError(
                    f"{', '.join(sorted(unknown))} is not in this release's records."
                )
    if not summary.strip():
        raise ServiceError("The report needs a summary.")
    body = document(RELEASE_REPORT, summary, sections)
    earlier = current_draft(release)
    origin = earlier.origin if earlier else "human"
    call_id = earlier.call_id if earlier else None
    draft = save_draft(release, actor, body, facts=facts, origin=origin, call_id=call_id)
    draft.edited_by = actor
    draft.edited_at = timezone.now()
    draft.save(update_fields=["edited_by", "edited_at", "updated_at"])
    return draft


def discard_draft(release: Release, actor) -> None:
    draft = current_draft(release)
    if draft is None:
        return
    with transaction.atomic():
        audit.record("report.discarded", "report", draft.pk, actor=actor, before={"state": "draft"})
        draft.delete()


def draft_is_stale(draft: Report, facts: Facts) -> bool:
    return draft.facts_hash != facts_hash(facts)


def sections_of(body: dict) -> dict[str, list[dict]]:
    return by_key(body)


def signed_report(release: Release) -> Report | None:
    return release.reports.filter(state=ReportState.SIGNED).order_by("-created_at").first()


def sign_off(release: Release, membership: Membership, reason: str | None) -> SignOff:
    """M8-06. The role is checked again here, at the moment of the action, and readiness is
    recomputed: what the person saw a minute ago may have changed."""
    if not can(membership.role, Action.SIGN_OFF):
        raise ServiceError(
            "Only owners, admins, project managers and QA leads can sign off a release.",
            code="forbidden",
        )
    if release.state == ReleaseState.SIGNED_OFF:
        raise ServiceError(f"Release {release.name} is already signed off.", code="conflict")
    if release.state == ReleaseState.CANCELLED:
        raise ServiceError(f"Release {release.name} was cancelled.", code="conflict")
    reason = (reason or "").strip()
    actor = membership.user
    with transaction.atomic():
        release = Release.objects.select_for_update().get(pk=release.pk)
        facts = build_facts(release)  # fresh facts, inside the lock
        draft = current_draft(release)
        if draft is not None and draft_is_stale(draft, facts):
            raise ServiceError(
                "Records changed since this report was drafted. Redraft it or discard the "
                "draft before signing off.",
                code="stale_report",
            )
        if draft is not None:
            body = {**draft.body, "facts": facts.as_dict()}
        else:
            from apps.reports.recommend import for_release

            body = report_body(facts, for_release(release, facts))
        readiness = body["facts"]["readiness"]
        if readiness != Readiness.READY and not reason:
            raise ServiceError(
                "Say why you are signing off while the release is not ready.", code="reason"
            )
        now = timezone.now()
        if draft is not None:  # the stored draft becomes the frozen signed copy
            draft.body, draft.state, draft.snapshot_at = body, ReportState.SIGNED, now
            draft.save(update_fields=["body", "state", "snapshot_at", "updated_at"])
            report = draft
        else:  # nothing drafted: Greenlit's own wording is stored, already signed and frozen
            report = Report.objects.create(
                org_id=release.org_id,
                project_id=release.project_id,
                release=release,
                display_no=next_number(release.project_id, release.org_id, CounterKind.REPORT),
                body=body,
                template=RELEASE_REPORT.key,
                facts_hash=facts_hash(facts),
                state=ReportState.SIGNED,
                snapshot_at=now,
                created_by=actor,
            )
        record = SignOff.objects.create(
            org_id=release.org_id,
            release=release,
            report=report,
            signed_by=actor,
            signed_at=now,
            readiness_at_signing=readiness,
            override_reason=reason if readiness != Readiness.READY else "",
            created_by=actor,
        )
        release.state = ReleaseState.SIGNED_OFF
        release.save(update_fields=["state", "updated_at"])
        audit.record(
            "release.signed_off",
            "release",
            release.pk,
            actor=actor,
            before={"state": ReleaseState.OPEN},
            after={
                "state": ReleaseState.SIGNED_OFF,
                "readiness": readiness,
                "report": format_display_id(CounterKind.REPORT, report.display_no),
                "override": bool(record.override_reason),
            },
        )
    return record
