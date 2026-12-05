"""Drafting a release report with AI (F5, F8; M8-04). Job args are IDs only (docs/jobs.md).

The model gets the facts as JSON and nothing else. Its words are checked line by line
(`apps.ai.checks.check_lines`): a line citing a record outside the facts, using a number the
facts do not hold, or speaking of shipping while the release is Not ready yet is dropped. A
summary that misstates readiness drops the whole report, and Greenlit's own wording is used
instead, so a person never sees a report that reads better than the data.
"""

import json

from apps.ai import checks, client, usage
from apps.ai.features import DRAFT_RELEASE_REPORT, RECOMMEND
from apps.core.choices import Origin
from apps.core.jobs import JobFailure, enqueue, job_handler
from apps.core.models import Job
from apps.core.services import ServiceError
from apps.reports import services
from apps.reports.facts import build_facts
from apps.reports.recommend import for_release
from apps.reports.templates import RELEASE_REPORT, document
from apps.runs.models import Release, ReleaseState

KIND = "draft_release_report"
AI_UNAVAILABLE = (
    "AI drafting is unavailable right now. The report below is Greenlit's own; you can edit "
    "it or try again later."
)
REPORT_DROPPED = (
    "The AI's report did not match the records, so Greenlit's own wording is shown. "
    "You can edit it."
)


def queue(release: Release, actor) -> Job:
    if release.state != ReleaseState.OPEN:
        raise ServiceError(f"Release {release.name} is not open, so its report is settled.")
    usage.ensure_allowance(release.org_id)
    return enqueue(KIND, org_id=release.org_id, user=actor, release_id=str(release.pk))


def latest_job(release: Release) -> Job | None:
    return (
        Job.objects.filter(kind=KIND, args__release_id=str(release.pk))
        .order_by("-created_at")
        .first()
    )


@job_handler(KIND, max_retries=1)
def draft_release_report(job, release_id: str) -> None:
    release = Release.objects.select_related("project").filter(pk=release_id).first()
    if release is None or release.state != ReleaseState.OPEN:
        return
    facts = build_facts(release)
    data = facts.as_dict()
    items = for_release(release, facts)
    fallback = services.report_body(facts, items)
    job.set_progress(0, 2, "Writing the report")
    try:
        written = client.run(
            DRAFT_RELEASE_REPORT,
            org_id=release.org_id,
            document=json.dumps(data, sort_keys=True, default=str),
            existing=[],
            job_id=job.pk,
        )
        job.set_progress(1, 2, "Writing what to do next")
        advised = client.run(
            RECOMMEND,
            org_id=release.org_id,
            document=json.dumps({"release": facts.release, "items": items}, default=str),
            existing=[],
            job_id=job.pk,
        )
    except usage.AllowanceUsedUp as error:
        raise JobFailure(error.message) from error
    except client.AiUnavailable as error:
        raise JobFailure(AI_UNAVAILABLE) from error

    sections: dict[str, list[dict]] = {}
    problem = checks.summary_ok(written.reply["summary"], facts=data)
    if problem:
        client.record_drops(written.call, [(problem, {"summary": written.reply["summary"]})])
    else:
        for section in written.reply["sections"]:
            checked = checks.check_lines(section["lines"], facts=data, readiness=facts.readiness)
            client.record_drops(written.call, checked.dropped)
            sections.setdefault(section["key"], []).extend(checked.kept)
    # Recommendations are checked against the items they summarise as well as the facts.
    checked = checks.check_lines(
        advised.reply["lines"],
        facts={**data, "items": items},
        readiness=facts.readiness,
        need_refs=False,
    )
    client.record_drops(advised.call, checked.dropped)

    if problem or not sections.get("results") and fallback_sections(fallback).get("results"):
        # The AI's report cannot be trusted as a whole: use Greenlit's wording, keep its
        # checked recommendations, and say so on the page.
        body = {**fallback, "notice": REPORT_DROPPED}
        if checked.kept:
            body = {
                **document(
                    RELEASE_REPORT,
                    fallback["summary"],
                    {**fallback_sections(fallback), "recommendations": checked.kept},
                ),
                "notice": REPORT_DROPPED,
            }
        origin = "greenlit"  # Greenlit's own wording, not a person's
    else:
        sections["recommendations"] = checked.kept
        body = document(RELEASE_REPORT, written.reply["summary"], sections)
        origin = Origin.AI
    services.save_draft(
        release, job.created_by, body, facts=facts, origin=origin, call_id=written.call.pk
    )
    job.set_progress(2, 2, "Done")


def fallback_sections(body: dict) -> dict[str, list[dict]]:
    return services.sections_of(body)
