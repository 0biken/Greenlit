"""Report templates (FR-RPT-07, docs/report-templates.md).

Every report Greenlit produces is one `ReportDocument`: a summary and an ordered list of
sections, each a list of lines, each line citing the record IDs behind it. A template fixes
which sections a report type has, their order and headings, and which may be left out. The web
page, the share link and the PDF all draw this one shape, so a report looks the same wherever it
is read, and whoever fills it (Greenlit's own wording, the AI, or a person editing) can only
fill the template's sections.
"""

from dataclasses import dataclass

from apps.core.services import ServiceError


@dataclass(frozen=True)
class Section:
    key: str
    heading: str
    required: bool = False
    guidance: str = ""  # what belongs here; also given to the AI


@dataclass(frozen=True)
class Template:
    key: str
    title: str  # the overline on the page and the PDF header
    sections: tuple[Section, ...]

    def section(self, key: str) -> Section | None:
        return next((s for s in self.sections if s.key == key), None)


RELEASE_REPORT = Template(
    key="release_report",
    title="Release report",
    sections=(
        Section(
            "results",
            "Results by area",
            required=True,
            guidance="One line per run: cases passed, failed, blocked and not run, and the "
            "defects filed for the failures.",
        ),
        Section(
            "open_defects",
            "Open defects",
            guidance="One line per defect that is still open or waiting for a retest, with "
            "its severity.",
        ),
        Section(
            "risks",
            "Risks",
            guidance="Critical requirements without tests, changes with open tasks, a deadline "
            "that is close while blockers remain.",
        ),
        Section(
            "recommendations",
            "What to do next",
            guidance="What to do next, blockers to readiness first, each line naming the "
            "records it is about.",
        ),
    ),
)

CHANGE_REQUEST = Template(
    key="change_request",
    title="Change request",
    sections=(
        Section("qa_tasks", "QA tasks", required=True),
        Section("dev_tasks", "Developer tasks"),
        Section("impact", "Impact on the release"),
    ),
)

TEMPLATES = {t.key: t for t in (RELEASE_REPORT, CHANGE_REQUEST)}


def document(template: Template, summary: str, sections: dict[str, list[dict]]) -> dict:
    """A report in its template's shape: sections in template order, headings from the
    template, empty optional sections left out. Unknown section keys are refused, so nothing
    outside the template can appear in a report."""
    unknown = set(sections) - {s.key for s in template.sections}
    if unknown:
        raise ServiceError(f"Not a section of this report: {', '.join(sorted(unknown))}.")
    out = []
    for spec in template.sections:
        lines = [
            {"text": str(line["text"]).strip(), "refs": list(line.get("refs", []))}
            for line in sections.get(spec.key, [])
            if str(line.get("text", "")).strip()
        ]
        if lines or spec.required:
            out.append({"key": spec.key, "heading": spec.heading, "lines": lines})
    return {
        "template": template.key,
        "title": template.title,
        "summary": summary.strip(),
        "sections": out,
    }


def by_key(body: dict) -> dict[str, list[dict]]:
    """The sections of a stored report body, keyed. Bodies signed before templates existed
    have headings but no keys; those are matched by heading."""
    template = TEMPLATES.get(body.get("template", "release_report"), RELEASE_REPORT)
    heading_to_key = {s.heading: s.key for s in template.sections}
    out: dict[str, list[dict]] = {}
    for section in body.get("sections", []):
        key = section.get("key") or heading_to_key.get(section.get("heading", ""))
        if key:
            out[key] = section.get("lines", [])
    return out
