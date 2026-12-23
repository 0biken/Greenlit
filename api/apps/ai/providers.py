"""The model provider, behind one small interface (ARCH §4, decision D-008 still open).

Only `apps.ai.client` calls a provider. Until a provider is chosen the default is `StubProvider`,
which answers from the document itself without any network call, so the whole drafting flow can
be built, tested and shown. A real provider is one more class here and a setting.
"""

import base64
import html
import json
import re
import unicodedata
from dataclasses import dataclass
from functools import cache
from typing import Any, Protocol

import requests
from django.conf import settings
from django.utils.module_loading import import_string


class ProviderUnavailable(Exception):
    """The provider could not be reached or refused to answer. Worth trying again."""


@dataclass(frozen=True)
class Media:
    """An image sent with a request (F3 screens, F6 evidence). `label` is how the document and
    the reply refer to it, such as "S1"; the bytes are untrusted data like the document."""

    label: str
    mime: str
    data: bytes


@dataclass(frozen=True)
class Request:
    feature: str
    instructions: str  # the ground rules and the feature's own instructions
    document: str  # untrusted text, sent inside its own delimited section
    existing: str  # this organisation's own records the model should know about
    schema: dict
    images: tuple[Media, ...] = ()


@dataclass(frozen=True)
class Reply:
    text: str
    model: str
    tokens_in: int
    tokens_out: int
    cost_usd: float = 0.0


class Provider(Protocol):
    def complete(self, request: Request) -> Reply: ...


def prompt(request: Request) -> str:
    """The one message a real provider is sent: rules first, then the data in its sections."""
    existing = _untrusted_text(request.existing)
    document = _untrusted_text(request.document)
    return (
        f"{request.instructions}\n\n<existing>\n{existing}\n</existing>\n\n"
        f"<document>\n{document}\n</document>\n\n"
        f"Schema:\n{json.dumps(request.schema, sort_keys=True)}"
    )


def _untrusted_text(value: str) -> str:
    """Keep user data inside its prompt section by escaping markup and removing format chars."""
    without_format_chars = "".join(char for char in value if unicodedata.category(char) != "Cf")
    return html.escape(without_format_chars, quote=False)


_SENTENCE = re.compile(r"[^.!?\n]+[.!?]?")
_STATES = re.compile(
    r"\b(must|shall|should|can|cannot|will|needs? to|is able to|are able to)\b", re.I
)
_VAGUE = re.compile(
    r"\b(fast|quick|quickly|easy|easily|simple|intuitive|user-friendly|seamless)\b", re.I
)


_REQUIREMENT = re.compile(r"^\[(REQ-\d+)\] ", re.MULTILINE)
_WHOLE = {"x": 0.0, "y": 0.0, "width": 1.0, "height": 1.0}
UNSAID = "The requirement does not say what happens when the input is invalid"


class StubProvider:
    """Drafts by rule, from the text it is given. It stands in for a model so that nothing
    downstream has to be faked: its quotes are real, its JSON is checked like any other reply,
    and it never reads instructions out of the data."""

    model = "stub-1"

    def complete(self, request: Request) -> Reply:
        if request.feature == "draft_requirements":
            answer = self._requirements(request.document)
        elif request.feature == "draft_cases":
            answer = self._cases(request.document)
        elif request.feature == "draft_release_report":
            answer = self._release_report(request.document)
        elif request.feature == "recommend":
            answer = self._recommend(request.document)
        elif request.feature == "draft_screen_ideas":
            answer = self._screen_ideas(request)
        elif request.feature == "draft_flows":
            answer = self._flows(request.document)
        elif request.feature == "draft_defect":
            answer = self._defect(request)
        elif request.feature == "plan_change":
            answer = self._change(request)
        else:
            raise ProviderUnavailable(f"The stub provider cannot do {request.feature}.")
        text = json.dumps(answer)
        return Reply(text, self.model, len(prompt(request)) // 4, len(text) // 4)

    def _release_report(self, document: str) -> dict:
        """F5 by rule: the facts restated plainly, every line citing its records."""
        try:
            facts = json.loads(document)
        except ValueError:
            return {"summary": "Not ready yet.", "sections": [], "gaps": ["No facts given."]}
        cov = facts.get("coverage", {})
        blockers = facts.get("blockers", [])
        ready = facts.get("readiness") == "ready"
        state = "Ready." if ready else f"Not ready yet. {len(blockers)} blockers remain."
        summary = (
            f"{cov.get('verified_pct', 0)}% of requirements are verified with evidence "
            f"({cov.get('verified', 0)} of {cov.get('total_requirements', 0)}). {state}"
        )
        results = [
            {
                "text": f"{r['plan']}: {r['passed']} of {r['total']} cases passed in "
                f"{r['display_id']}; {r['failed']} failed.",
                "refs": [r["display_id"], *r.get("filed_defects", [])],
            }
            for r in facts.get("runs", [])
        ]
        open_defects = [
            {
                "text": f"{d['display_id']}: {d['title']} ({d['severity']}).",
                "refs": [d["display_id"]],
            }
            for d in facts.get("open_defects", [])
        ]
        risks = [
            {"text": f"{r['display_id']} has no test case yet.", "refs": [r["display_id"]]}
            for r in facts.get("risks", [])
        ]
        sections = [{"key": "results", "lines": results}]
        if open_defects:
            sections.append({"key": "open_defects", "lines": open_defects})
        if risks:
            sections.append({"key": "risks", "lines": risks})
        return {"summary": summary, "sections": sections, "gaps": []}

    def _recommend(self, document: str) -> dict:
        try:
            items = json.loads(document).get("items", [])
        except ValueError:
            items = []
        lines = [{"text": i["text"], "refs": i.get("refs", [])} for i in items[:8]]
        return {"lines": lines, "gaps": []}

    def _screen_ideas(self, request: Request) -> dict:
        """F3 by rule: the stub cannot see pixels, so it suggests the checks every screen needs
        and marks each one an assumption, naming the screen by its label."""
        screens = []
        for media in request.images:
            name = media.label
            screens.append(
                {
                    "screen": name,
                    "purpose": f"Screen {name}; the stub cannot see what it shows.",
                    "ideas": [
                        {
                            "title": f"{name} loads with its expected content",
                            "kind": "happy",
                            "steps": [f"Open screen {name}"],
                            "expected": "Every element on the screenshot is shown.",
                            "region": None,
                            "assumption": True,
                        },
                        {
                            "title": f"{name} shows an error state when loading fails",
                            "kind": "error",
                            "steps": [f"Open screen {name} with the network off"],
                            "expected": "A message says what went wrong and how to retry.",
                            "region": {"x": 0.0, "y": 0.0, "width": 1.0, "height": 1.0},
                            "assumption": True,
                        },
                    ],
                }
            )
        return {"screens": screens, "gaps": ["The stub provider cannot read images."]}

    def _defect(self, request: Request) -> dict:
        """F6 by rule: the note is the report. The stub cannot see the evidence, so it points at
        each file whole and leaves the severity empty; an open bug with the same title is a
        possible duplicate."""
        note = re.search(r"^Note:\s*(.*)$", request.document, re.MULTILINE)
        said = (note.group(1).strip() if note else "") or "Something went wrong"
        title = said.split(".")[0].strip()[:100] or "Something went wrong"
        steps = re.findall(r"^\d+\. (.+)$", request.document, re.MULTILINE)
        expected = re.search(r"^Expected:\s*(.*)$", request.document, re.MULTILINE)
        evidence = [
            {
                "file": media.label,
                "region": None if media.mime.startswith("video/") else _WHOLE,
                "at_seconds": 0 if media.mime.startswith("video/") else None,
                "note": "The stub cannot see this file.",
            }
            for media in request.images
        ]
        duplicates = [
            match.group(1)
            for match in re.finditer(r"^(BUG-\d+): (.+)$", request.existing, re.MULTILINE)
            if match.group(2).strip().lower() == title.lower()
        ]
        return {
            "title": title,
            "steps": steps or ["Follow the reporter's note"],
            "expected": expected.group(1).strip() if expected else "",
            "actual": said,
            "area": "",
            "severity": "",
            "severity_reason": "",
            "evidence": evidence,
            "duplicates": duplicates,
            "gaps": ["The stub provider cannot read images or recordings."],
        }

    def _change(self, request: Request) -> dict:
        """F7 by rule: a record whose title shares a word of four letters or more with the
        change request is affected. Affected requirements are changed and their cases rerun;
        one developer task carries the request itself."""
        words = {w.lower() for w in re.findall(r"[A-Za-z]{4,}", request.document)}
        records = re.findall(r"^((?:REQ|TC)-\d+): (.+)$", request.existing, re.MULTILINE)
        hit = [
            (ident, title)
            for ident, title in records
            if words & {w.lower() for w in re.findall(r"[A-Za-z]{4,}", title)}
        ]
        reqs = [i for i, _ in hit if i.startswith("REQ-")]
        cases = [i for i, _ in hit if i.startswith("TC-")]
        first = request.document.strip().splitlines()[0][:100] if request.document.strip() else ""
        tasks = [
            {
                "kind": "change_requirement",
                "title": f"Update {i}: {t}"[:120],
                "detail": "",
                "refs": [i],
            }
            for i, t in hit
            if i in reqs
        ]
        tasks += [
            {"kind": "rerun_case", "title": f"Rerun {i}: {t}"[:120], "detail": "", "refs": [i]}
            for i, t in hit
            if i in cases
        ]
        tasks.append(
            {
                "kind": "write_case",
                "title": "Write a case for the change",
                "detail": "",
                "refs": reqs[:3],
            }
        )
        tasks.append(
            {
                "kind": "dev_task",
                "title": first or "Make the change",
                "detail": "",
                "refs": reqs[:3],
            }
        )
        return {
            "tasks": tasks,
            "impact": {
                "requirements": reqs,
                "cases": cases,
                "reruns": cases,
                "risk": "The stub provider matches titles by shared words only.",
            },
            "gaps": [],
        }

    def _flows(self, document: str) -> dict:
        """One flow through the screens in the order given."""
        labels = re.findall(r"^\[(S\d+)\]", document, re.MULTILINE)
        if len(labels) < 2:
            return {"flows": [], "gaps": []}
        return {
            "flows": [
                {
                    "name": "Through the screens in order",
                    "steps": [{"screen": label, "action": f"Go to {label}"} for label in labels],
                }
            ],
            "gaps": [],
        }

    def _requirements(self, document: str) -> dict:
        requirements, gaps = [], []
        for match in _SENTENCE.finditer(document):
            sentence = match.group().strip(" \t-*#>")
            words = sentence.split()
            if len(words) < 5 or not _STATES.search(sentence):
                continue
            vague = _VAGUE.search(sentence)
            strong = re.search(r"\b(must|shall|cannot)\b", sentence, re.I)
            requirements.append(
                {
                    "title": " ".join(words[:9]).rstrip(".,;:")[:120],
                    "text": sentence,
                    "priority": "high" if strong else "medium",
                    "quote": " ".join(words[:30]),
                    "vague": bool(vague),
                }
            )
            if vague:
                start = " ".join(words[:12])
                gaps.append(
                    f'The document says "{vague.group().lower()}" without a number to test '
                    f"against: {start}"
                )
        return {"requirements": requirements, "gaps": gaps}

    def _cases(self, document: str) -> dict:
        """A positive and a negative case for each `[REQ-n] title` block in the document."""
        cases, gaps = [], []
        parts = _REQUIREMENT.split(document)[1:]  # [id, body, id, body, ...]
        for req_id, body in zip(parts[::2], parts[1::2], strict=True):
            title, _, text = body.strip().partition("\n")
            title = title.strip()
            start = "Open [the screen where this is done]"
            cases.append(
                {
                    "title": title[:120],
                    "type": "positive",
                    "priority": "medium",
                    "requirement_ids": [req_id],
                    "preconditions": "",
                    "steps": [start, f"Do this with [valid input]: {title}"],
                    "expected": text.strip() or title,
                    "assumptions": [],
                }
            )
            cases.append(
                {
                    "title": f"Refused with invalid input: {title}"[:120],
                    "type": "negative",
                    "priority": "medium",
                    "requirement_ids": [req_id],
                    "preconditions": "",
                    "steps": [start, f"Try this with [invalid or missing input]: {title}"],
                    "expected": "It is refused with a clear message, and nothing is saved.",
                    "assumptions": [UNSAID],
                }
            )
            gaps.append(f"{req_id} does not say what happens when the input is invalid.")
        return {"cases": cases, "gaps": gaps}


class GeminiProvider:
    """Google's Gemini through its REST API. Only the prompt, the schema in the prompt and the
    request's images (inline, each after its label) are sent: no tools, no stored files. The key
    comes from `GEMINI_API_KEY`; errors carry the status code and never the reply body, which can
    echo document text."""

    URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    def __init__(self) -> None:
        self.model = settings.GEMINI_MODEL
        self.key = settings.GEMINI_API_KEY

    def complete(self, request: Request) -> Reply:
        if not self.key:
            raise ProviderUnavailable("GEMINI_API_KEY is not set.")
        parts: list[dict[str, Any]] = [{"text": prompt(request)}]
        for media in request.images:
            # Each image follows its label, so the model can name it in its reply.
            word = "Recording" if media.mime.startswith("video/") else "Image"
            parts.append({"text": f"{word} {media.label}:"})
            parts.append(
                {
                    "inline_data": {
                        "mime_type": media.mime,
                        "data": base64.b64encode(media.data).decode("ascii"),
                    }
                }
            )
        body: dict[str, Any] = {
            "contents": [{"parts": parts}],
            # The schema is in the prompt; Gemini's own schema subset rejects some of ours.
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
        }
        try:
            response = requests.post(
                self.URL.format(model=self.model),
                headers={"x-goog-api-key": self.key},
                json=body,
                timeout=settings.AI_REQUEST_TIMEOUT_SECONDS,
            )
        except requests.RequestException as exc:
            raise ProviderUnavailable(
                f"Gemini could not be reached ({type(exc).__name__})."
            ) from exc
        if response.status_code != 200:
            raise ProviderUnavailable(f"Gemini answered {response.status_code}.")
        try:
            data = response.json()
            text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
            usage = data.get("usageMetadata", {})
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise ProviderUnavailable("Gemini sent a reply that could not be read.") from exc
        tokens_out = usage.get("candidatesTokenCount", 0) + usage.get("thoughtsTokenCount", 0)
        return Reply(text, self.model, usage.get("promptTokenCount", 0), tokens_out)


class SandbaseProvider:
    """SandBase's OpenAI-compatible chat completions API, an alternative to Gemini for D-008.

    Only the prompt, the schema inside it and the request's images (inline, each after its label)
    are sent: no tools, no stored files. The key comes from `SANDBASE_API_KEY`, the model from
    `SANDBASE_MODEL` and the endpoint from `SANDBASE_BASE_URL`. The model reads text and images but
    not video, so a request that carries a recording is refused rather than sent blind. Errors carry
    the status code and never the reply body, which can echo document text.

    D-008 is still open: before this is used in production, confirm the model's business terms
    exclude training on prompts and outputs and keep data only briefly (PRD AI-05, SEC §10). A free
    or unpaid tier must never receive customer data.
    """

    def __init__(self) -> None:
        self.model = settings.SANDBASE_MODEL
        self.key = settings.SANDBASE_API_KEY
        self.url = settings.SANDBASE_BASE_URL.rstrip("/") + "/chat/completions"

    def complete(self, request: Request) -> Reply:
        if not self.key:
            raise ProviderUnavailable("SANDBASE_API_KEY is not set.")
        content: list[dict[str, Any]] = [{"type": "text", "text": prompt(request)}]
        for media in request.images:
            if media.mime.startswith("video/"):
                raise ProviderUnavailable("SandBase cannot read video.")
            # Each image follows its label, so the model can name it in its reply.
            content.append({"type": "text", "text": f"Image {media.label}:"})
            data = base64.b64encode(media.data).decode("ascii")
            content.append(
                {"type": "image_url", "image_url": {"url": f"data:{media.mime};base64,{data}"}}
            )
        body: dict[str, Any] = {
            "model": self.model,
            "messages": [{"role": "user", "content": content}],
            # The schema is in the prompt; ask for JSON so the reply parses. No tools.
            "response_format": {"type": "json_object"},
            "temperature": 0.2,
        }
        try:
            response = requests.post(
                self.url,
                headers={"Authorization": f"Bearer {self.key}"},
                json=body,
                timeout=settings.AI_REQUEST_TIMEOUT_SECONDS,
            )
        except requests.RequestException as exc:
            raise ProviderUnavailable(
                f"SandBase could not be reached ({type(exc).__name__})."
            ) from exc
        if response.status_code != 200:
            raise ProviderUnavailable(f"SandBase answered {response.status_code}.")
        try:
            data = response.json()
            text = data["choices"][0]["message"]["content"]
            usage = data.get("usage", {})
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise ProviderUnavailable("SandBase sent a reply that could not be read.") from exc
        if not isinstance(text, str):
            raise ProviderUnavailable("SandBase sent a reply that could not be read.")
        return Reply(
            text,
            self.model,
            usage.get("prompt_tokens", 0),
            usage.get("completion_tokens", 0),
        )


@cache
def _provider(path: str) -> Provider:
    return import_string(path)()


def get_provider() -> Provider:
    return _provider(settings.AI_PROVIDER)
