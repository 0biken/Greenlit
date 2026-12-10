"""Checks on what the model said, before any of it becomes a draft (M2-05; AI §4, §5).

Pure functions: they take the parsed reply and this project's own data, and return what may be
kept and what was dropped and why. A dropped item is never repaired: an invented quote, an ID
that does not exist or a title that is too long means the item is left out and counted.
"""

import re
from bisect import bisect_left
from dataclasses import dataclass, field
from difflib import SequenceMatcher

import jsonschema

TITLE_MAX = 120
STEPS_MAX = 20
QUOTE_WORDS = (5, 30)
DUPLICATE_RATIO = 0.9

# Reasons an item is dropped. Stored on `AiDroppedItem.reason`.
QUOTE_NOT_FOUND = "quote_not_found"
QUOTE_LENGTH = "quote_length"
UNKNOWN_ID = "unknown_id"
TOO_LONG = "too_long"
OUTSIDE_IMAGE = "outside_image"
NO_REQUIREMENT = "no_requirement"
EMPTY_STEP = "empty_step"


def matches_schema(reply: object, schema: dict) -> bool:
    try:
        jsonschema.validate(reply, schema)
    except jsonschema.ValidationError:
        return False
    return True


def _normalised(text: str) -> tuple[str, list[int]]:
    """The text with every run of whitespace as one space, and for each character of it the
    position it came from. Only whitespace is normalised: a quote must match word for word."""
    out: list[str] = []
    origin: list[int] = []
    in_space = False
    for position, char in enumerate(text):
        if char.isspace():
            if not in_space and out:
                out.append(" ")
                origin.append(position)
            in_space = True
        else:
            out.append(char)
            origin.append(position)
            in_space = False
    return "".join(out), origin


class Document:
    """A source's stored text, ready to look quotes up in."""

    def __init__(self, text: str):
        self.text = text
        self._flat, self._origin = _normalised(text)

    def find(self, quote: str, start: int = 0, end: int | None = None) -> tuple[int, int] | None:
        """Where `quote` is in the text, word for word, as (start, end) positions; else None.
        Looked for between `start` and `end` first (the section it was drafted from)."""
        flat_quote = " ".join(quote.split())
        if not flat_quote:
            return None
        found = -1
        if end is not None:
            lo, hi = bisect_left(self._origin, start), bisect_left(self._origin, end)
            found = self._flat.find(flat_quote, lo, hi)
        if found < 0:
            found = self._flat.find(flat_quote)
        if found < 0:
            return None
        last = found + len(flat_quote) - 1
        return self._origin[found], self._origin[last] + 1


def quote_length_ok(quote: str) -> bool:
    return QUOTE_WORDS[0] <= len(quote.split()) <= QUOTE_WORDS[1]


def region_ok(region: dict) -> bool:
    """An image region as x, y, width, height, each 0 to 1, lying inside the image (AI §5)."""
    try:
        x, y, w, h = (float(region[k]) for k in ("x", "y", "width", "height"))
    except (KeyError, TypeError, ValueError):
        return False
    return 0 <= x and 0 <= y and w > 0 and h > 0 and x + w <= 1 and y + h <= 1


def possible_duplicate(title: str, text: str, existing: list[dict]) -> str | None:
    """The display ID of an existing record this one nearly repeats, if any."""
    for record in existing:
        same_title = SequenceMatcher(None, title.lower(), record["title"].lower()).ratio()
        same_text = SequenceMatcher(None, text.lower(), record.get("text", "").lower()).ratio()
        if max(same_title, same_text) >= DUPLICATE_RATIO:
            return record["display_id"]
    return None


@dataclass
class Checked:
    kept: list[dict] = field(default_factory=list)
    dropped: list[tuple[str, dict]] = field(default_factory=list)  # (reason, the item as sent)


def check_requirements(
    items: list[dict],
    document: Document,
    *,
    section: tuple[int, int],
    existing: list[dict],
) -> Checked:
    """F1. Each kept item gains `start` and `end` (where its quote is in the document) and
    `possible_duplicate_of` when it nearly repeats a record in `existing`
    (`[{display_id, title, text}]`, this project's requirements)."""
    known = {record["display_id"].upper() for record in existing}
    out = Checked()
    for item in items:
        if len(item["title"]) > TITLE_MAX:
            out.dropped.append((TOO_LONG, item))
            continue
        cited = item.get("duplicate_of")
        if cited and cited.upper() not in known:
            out.dropped.append((UNKNOWN_ID, item))
            continue
        if not quote_length_ok(item["quote"]):
            out.dropped.append((QUOTE_LENGTH, item))
            continue
        where = document.find(item["quote"], *section)
        if where is None:
            out.dropped.append((QUOTE_NOT_FOUND, item))
            continue
        duplicate = (cited.upper() if cited else None) or possible_duplicate(
            item["title"], item["text"], existing
        )
        out.kept.append(
            {**item, "start": where[0], "end": where[1], "possible_duplicate_of": duplicate}
        )
    return out


def _same_steps(steps: list[str], other: list[str]) -> bool:
    a, b = "\n".join(steps).lower(), "\n".join(other).lower()
    return SequenceMatcher(None, a, b).ratio() >= DUPLICATE_RATIO


def check_cases(items: list[dict], *, asked: set[str], existing: list[dict]) -> Checked:
    """F2. `asked` are the requirement IDs sent in this request: a case may cite only those,
    so an ID the model made up, or one it was not given, drops the case. `existing` are this
    project's accepted cases (`[{display_id, steps, requirement_ids}]`). Each kept item has
    its `requirement_ids` in upper case and `possible_duplicate_of` when an accepted case on
    one of the same requirements has nearly the same steps."""
    asked = {r.upper() for r in asked}
    out = Checked()
    for item in items:
        cited = [r.upper() for r in item["requirement_ids"]]
        if len(item["title"]) > TITLE_MAX or len(item["steps"]) > STEPS_MAX:
            out.dropped.append((TOO_LONG, item))
        elif not cited:
            out.dropped.append((NO_REQUIREMENT, item))
        elif not set(cited) <= asked:
            out.dropped.append((UNKNOWN_ID, item))
        elif not item["steps"] or not all(step.strip() for step in item["steps"]):
            out.dropped.append((EMPTY_STEP, item))
        else:
            duplicate = next(
                (
                    case["display_id"]
                    for case in existing
                    if set(cited) & {r.upper() for r in case["requirement_ids"]}
                    and _same_steps(item["steps"], case["steps"])
                ),
                None,
            )
            out.kept.append({**item, "requirement_ids": cited, "possible_duplicate_of": duplicate})
    return out


# --- reports and recommendations (AI F5, F8) ---------------------------------------------------

WRONG_NUMBER = "wrong_number"
WRONG_READINESS = "wrong_readiness"
SHIP_WORDING = "ship_wording"
NO_REFS = "no_refs"

ID_PATTERN = re.compile(r"\b(?:REQ|TP|TC|RUN|EV|BUG|RPT|CR)-\d+\b")
NUMBER_PATTERN = re.compile(r"(?<![\w.-])\d+(?:\.\d+)?")
SHIP_PATTERN = re.compile(
    r"\b(ready to (ship|release|launch|go)|safe to (ship|release|launch)|good to go|"
    r"ship it|go ahead and (ship|release)|recommend (shipping|releasing|launching)|"
    r"can be (shipped|released)|is ready)\b",
    re.IGNORECASE,
)


def _walk(value, ids: set[str], numbers: set[str]) -> None:
    if isinstance(value, dict):
        for v in value.values():
            _walk(v, ids, numbers)
    elif isinstance(value, list):
        for v in value:
            _walk(v, ids, numbers)
    elif isinstance(value, bool):
        return
    elif isinstance(value, int | float):
        numbers.add(str(value))
    elif isinstance(value, str):
        ids.update(ID_PATTERN.findall(value))
        numbers.update(NUMBER_PATTERN.findall(ID_PATTERN.sub(" ", value)))


def known_values(facts: dict) -> tuple[set[str], set[str]]:
    """Every record ID and every number that appears anywhere in the facts."""
    ids: set[str] = set()
    numbers: set[str] = set()
    _walk(facts, ids, numbers)
    return ids, numbers


def _numbers_in(text: str, release_name: str) -> list[str]:
    text = ID_PATTERN.sub(" ", text).replace(release_name, " ")
    return NUMBER_PATTERN.findall(text)


def check_lines(
    lines: list[dict], *, facts: dict, readiness: str, need_refs: bool = True
) -> Checked:
    """Lines of a report or recommendation list. A line is dropped when it cites an ID that
    is not in the facts, has no ID at all, uses a number the facts do not hold, or speaks of
    shipping while the release is Not ready yet."""
    ids, numbers = known_values(facts)
    release_name = str(facts.get("release", "")) or "\0"
    out = Checked()
    for line in lines:
        text, refs = line["text"], list(line.get("refs", []))
        cited = set(refs) | set(ID_PATTERN.findall(text))
        if cited - ids:
            out.dropped.append((UNKNOWN_ID, line))
        elif need_refs and not cited:
            out.dropped.append((NO_REFS, line))
        elif set(_numbers_in(text, release_name)) - numbers:
            out.dropped.append((WRONG_NUMBER, line))
        elif readiness != "ready" and SHIP_PATTERN.search(text):
            out.dropped.append((SHIP_WORDING, line))
        else:
            out.kept.append({"text": text, "refs": sorted(cited)})
    return out


def summary_ok(summary: str, *, facts: dict) -> str | None:
    """None when the summary states readiness exactly as computed and uses only the facts'
    numbers; otherwise the drop reason. A bad summary drops the whole report (AI §6)."""
    readiness = facts.get("readiness")
    says_not_ready = "not ready yet" in summary.lower()
    if readiness == "ready" and (says_not_ready or "ready" not in summary.lower()):
        return WRONG_READINESS
    if readiness != "ready" and (not says_not_ready or SHIP_PATTERN.search(summary)):
        return WRONG_READINESS
    _, numbers = known_values(facts)
    blockers = str(len(facts.get("blockers", [])))
    allowed = numbers | {blockers}
    if set(_numbers_in(summary, str(facts.get("release", "")) or "\0")) - allowed:
        return WRONG_NUMBER
    return None


# --- F3: screens -----------------------------------------------------------------------------

UNKNOWN_SCREEN = "unknown_screen"
FLOW_STEPS_MAX = 15


def check_screen_ideas(screens: list[dict], labels: set[str]) -> tuple[dict[str, dict], list]:
    """Per screen label: its purpose and the ideas that passed. An idea about a screen not in
    the batch, with a region outside the image, an empty or overlong title, no steps or too
    many is dropped."""
    kept: dict[str, dict] = {}
    dropped: list[tuple[str, dict]] = []
    for screen in screens:
        label = screen.get("screen", "")
        if label not in labels:
            dropped.append((UNKNOWN_SCREEN, {"screen": label}))
            continue
        entry = kept.setdefault(label, {"purpose": screen.get("purpose", "")[:300], "ideas": []})
        for idea in screen.get("ideas", []):
            title = idea.get("title", "").strip()
            steps = [s.strip() for s in idea.get("steps", []) if s.strip()]
            if not title or len(title) > TITLE_MAX:
                dropped.append((TOO_LONG, {"screen": label, "title": title[:200]}))
            elif not steps or len(steps) > STEPS_MAX:
                dropped.append((EMPTY_STEP, {"screen": label, "title": title}))
            elif idea.get("region") is not None and not region_ok(idea["region"]):
                dropped.append((OUTSIDE_IMAGE, {"screen": label, "title": title}))
            else:
                entry["ideas"].append({**idea, "title": title, "steps": steps})
    return kept, dropped


def check_flows(flows: list[dict], labels: set[str]) -> tuple[list[dict], list]:
    """A flow naming a screen not in the set, or with fewer than two or too many steps, is
    dropped whole: a flow with a hole in it would mislead."""
    kept: list[dict] = []
    dropped: list[tuple[str, dict]] = []
    for flow in flows:
        name = flow.get("name", "").strip()
        steps = flow.get("steps", [])
        unknown = [s.get("screen") for s in steps if s.get("screen") not in labels]
        if unknown:
            dropped.append((UNKNOWN_SCREEN, {"flow": name[:200], "screens": unknown[:5]}))
        elif not name or len(name) > TITLE_MAX or not 2 <= len(steps) <= FLOW_STEPS_MAX:
            dropped.append((TOO_LONG, {"flow": name[:200]}))
        else:
            kept.append({"name": name, "steps": steps})
    return kept, dropped


# --- F6: bug report from evidence --------------------------------------------------------------

UNKNOWN_FILE = "unknown_file"
NO_SEVERITY_REASON = "no_severity_reason"
STATES_CAUSE = "states_cause"
CAUSE_PATTERN = re.compile(r"\b(because|caused by|due to|the cause|root cause)\b", re.I)


def _without_cause(text: str) -> tuple[str, bool]:
    """The text with any sentence that states a cause taken out (AI §3 F6 must not)."""
    sentences = re.findall(r"[^.!?\n]+[.!?]?\s*", text)
    kept = [s for s in sentences if not CAUSE_PATTERN.search(s)]
    return "".join(kept).strip(), len(kept) != len(sentences)


def check_defect(reply: dict, *, labels: dict[str, bool], open_ids: set[str]) -> tuple[dict, list]:
    """The parts of an F6 reply that pass. `labels` maps each evidence label to whether it is a
    recording. Pointers to unknown files or outside an image, duplicates that are not open bugs
    on the project, and a severity with no stated reason are dropped; sentences that state a
    cause are taken out. The report itself is always kept: the bug exists already."""
    dropped: list[tuple[str, dict]] = []
    out: dict = {}
    title = reply.get("title", "").strip()
    if len(title) > TITLE_MAX:
        dropped.append((TOO_LONG, {"field": "title"}))
        title = title[:TITLE_MAX].rsplit(" ", 1)[0]
    out["title"] = title
    steps = [s.strip() for s in reply.get("steps", []) if s.strip()]
    if len(steps) > STEPS_MAX:
        dropped.append((TOO_LONG, {"field": "steps"}))
        steps = steps[:STEPS_MAX]
    for name in ("expected", "actual"):
        text, cut = _without_cause(reply.get(name, ""))
        if cut:
            dropped.append((STATES_CAUSE, {"field": name}))
        out[name] = text
    cut_steps = [s for s in steps if CAUSE_PATTERN.search(s)]
    if cut_steps:
        dropped.append((STATES_CAUSE, {"field": "steps"}))
    out["steps"] = [s for s in steps if s not in cut_steps]
    out["area"] = reply.get("area", "").strip()[:80]
    severity = reply.get("severity", "")
    if severity and not reply.get("severity_reason", "").strip():
        dropped.append((NO_SEVERITY_REASON, {"severity": severity}))
        severity = ""
    out["severity"] = severity
    out["severity_reason"] = reply.get("severity_reason", "").strip()[:300] if severity else ""
    pointers = []
    for pointer in reply.get("evidence", []):
        label = pointer.get("file", "")
        if label not in labels:
            dropped.append((UNKNOWN_FILE, {"file": label[:20]}))
            continue
        region = pointer.get("region")
        at = pointer.get("at_seconds")
        if labels[label]:
            region = None
            at = at if isinstance(at, int | float) and at >= 0 else None
        else:
            at = None
            if region is not None and not region_ok(region):
                dropped.append((OUTSIDE_IMAGE, {"file": label}))
                continue
        pointers.append(
            {
                "file": label,
                "region": region,
                "at_seconds": at,
                "note": pointer.get("note", "")[:200],
            }
        )
    out["evidence"] = pointers
    duplicates = []
    for ident in reply.get("duplicates", []):
        if ident in open_ids and ident not in duplicates:
            duplicates.append(ident)
        elif ident not in open_ids:
            dropped.append((UNKNOWN_ID, {"id": str(ident)[:20]}))
    out["duplicates"] = duplicates
    return out, dropped


def check_imported_defects(
    reply: dict, document: Document, *, open_ids: set[str], section: tuple[int, int]
) -> tuple[list, list]:
    """F4: retain only defect drafts anchored to exact report text; severity needs its own quote."""
    kept, dropped = [], []
    for item in reply.get("defects", []):
        title = item.get("title", "").strip()
        quote = item.get("reported_text_quote", "").strip()
        if not title or len(title) > TITLE_MAX:
            dropped.append((TOO_LONG, {"field": "title"}))
            continue
        where = document.find(quote, *section)
        if where is None or not (section[0] <= where[0] and where[1] <= section[1]):
            dropped.append((QUOTE_NOT_FOUND, {"field": "reported_text_quote"}))
            continue
        severity = item.get("severity", "")
        severity_quote = item.get("severity_text", "").strip()
        if severity and (
            severity not in ("critical", "high", "medium", "low")
            or (severity_where := document.find(severity_quote, *section)) is None
            or not (section[0] <= severity_where[0] and severity_where[1] <= section[1])
            or re.search(rf"\b{re.escape(severity)}\b", severity_quote, flags=re.IGNORECASE) is None
        ):
            dropped.append((NO_SEVERITY_REASON, {"severity": severity}))
            severity = ""
        steps = [step.strip() for step in item.get("steps", []) if step.strip()][:STEPS_MAX]
        duplicates = []
        for ident in item.get("duplicates", []):
            if ident in open_ids and ident not in duplicates:
                duplicates.append(ident)
            elif ident not in open_ids:
                dropped.append((UNKNOWN_ID, {"id": str(ident)[:20]}))
        kept.append(
            {
                **item,
                "title": title,
                "reported_text": document.text[where[0] : where[1]],
                "reported_text_start": where[0],
                "steps": steps,
                "severity": severity,
                "severity_text": severity_quote if severity else "",
                "duplicates": duplicates,
            }
        )
    return kept, dropped


# --- F7: change request plan ---------------------------------------------------------------------

NEEDS_REFS = ("change_requirement", "update_case", "rerun_case")
TASKS_MAX = 40
ESTIMATE = "estimate"
ESTIMATE_PATTERN = re.compile(
    r"\b(\d+(?:\.\d+)?\s*(?:days?|weeks?|hours?|sprints?)|by (?:mon|tues|wednes|thurs|fri)day)\b",
    re.I,
)


def check_change_plan(reply: dict, known: set[str]) -> tuple[dict, list]:
    """The tasks and impact that pass. IDs not in the project are taken out (FR-CHG-02); a task
    that must name a record and names none that exist is dropped, as is one that estimates
    time (AI §3 F7 must not)."""
    dropped: list[tuple[str, dict]] = []
    tasks = []
    for task in reply.get("tasks", [])[:TASKS_MAX]:
        title = task.get("title", "").strip()
        detail = task.get("detail", "").strip()
        refs = [r for r in dict.fromkeys(task.get("refs", [])) if isinstance(r, str)]
        unknown = [r for r in refs if r not in known]
        for ident in unknown:
            dropped.append((UNKNOWN_ID, {"id": ident[:20]}))
        refs = [r for r in refs if r in known]
        if not title or len(title) > TITLE_MAX:
            dropped.append((TOO_LONG, {"title": title[:200]}))
        elif task.get("kind") in NEEDS_REFS and not refs:
            dropped.append((UNKNOWN_ID, {"title": title, "kind": task.get("kind")}))
        elif ESTIMATE_PATTERN.search(title) or ESTIMATE_PATTERN.search(detail):
            dropped.append((ESTIMATE, {"title": title}))
        else:
            tasks.append(
                {"kind": task["kind"], "title": title, "detail": detail[:2000], "refs": refs}
            )
    impact_in = reply.get("impact", {})
    impact: dict = {}
    for key in ("requirements", "cases", "reruns"):
        ids = [r for r in dict.fromkeys(impact_in.get(key, [])) if isinstance(r, str)]
        for ident in ids:
            if ident not in known:
                dropped.append((UNKNOWN_ID, {"id": ident[:20], "in": key}))
        impact[key] = [r for r in ids if r in known]
    risk = impact_in.get("risk", "").strip()[:600]
    if ESTIMATE_PATTERN.search(risk):
        dropped.append((ESTIMATE, {"in": "risk"}))
        risk = ""
    impact["risk"] = risk
    return {"tasks": tasks, "impact": impact}, dropped
