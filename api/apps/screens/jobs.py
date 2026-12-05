"""The F3 job: read a screenshot set (AI §3 F3; docs/jobs.md). Arguments are IDs only.

Screens go to the model six at a time with their images; each batch gives each screen its
purpose and test ideas. Then one more call, over the screens' names and purposes only (no
images), gives the user flows. Every idea and flow is checked (`apps.ai.checks`) before it is
stored. Safe to run again: a screen that already has ideas is not sent, and flows are drafted
only once.
"""

import io

from PIL import Image, UnidentifiedImageError

from apps.ai import checks, client, usage
from apps.ai.features import DRAFT_FLOWS, DRAFT_SCREEN_IDEAS
from apps.ai.providers import Media
from apps.core.jobs import JobFailure, job_handler
from apps.files.models import StoredFile
from apps.files.storage import get_storage
from apps.screens import services
from apps.screens.models import Screen, ScreenIdea, UserFlow
from apps.sources.models import SourceDocument, SourceKind, SourceState

BATCH = 6
MIME = {"png": "image/png", "jpeg": "image/jpeg", "webp": "image/webp"}
AI_UNAVAILABLE = (
    "The AI could not read the screens right now. The screens are saved; try reading them "
    "again later."
)


def file_became_available(stored: StoredFile) -> None:
    """Called by the file service when a scan passes (and by nothing else)."""
    if stored.kind != "screenshot":
        return
    for document in SourceDocument.objects.filter(
        kind=SourceKind.SCREENSHOT_SET, screens__file=stored
    ).distinct():
        services.files_changed(document)


def _media(screen: Screen) -> Media:
    with get_storage().open(screen.file.storage_key) as handle:
        data = handle.read()
    if not screen.width:
        try:
            with Image.open(io.BytesIO(data)) as image:
                screen.width, screen.height = image.size
            screen.save(update_fields=["width", "height", "updated_at"])
        except (UnidentifiedImageError, OSError):
            pass  # the size is only for drawing regions; the model can still read the image
    return Media(screen.label, MIME.get(screen.file.detected_type, "image/png"), data)


def _ready(document: SourceDocument) -> None:
    document.state = SourceState.READY
    document.save(update_fields=["state", "updated_at"])


@job_handler(services.JOB, max_retries=1)
def read_screens(job, source_id: str) -> None:
    document = SourceDocument.objects.filter(pk=source_id, kind=SourceKind.SCREENSHOT_SET).first()
    if document is None:
        return
    screens = list(document.screens.select_related("file"))
    todo = [s for s in screens if not s.ideas.exists()]
    batches = [todo[i : i + BATCH] for i in range(0, len(todo), BATCH)]
    total = len(batches) + 1
    try:
        for index, batch in enumerate(batches):
            first, last = batch[0].position, batch[-1].position
            job.set_progress(
                index,
                total,
                f"Reading screen {first}"
                if first == last
                else f"Reading screens {first} to {last}",
            )
            _read_batch(document, job, batch)
        job.set_progress(len(batches), total, "Working out the user flows")
        _draft_flows(document, job, screens)
    except (usage.AllowanceUsedUp, client.AiUnavailable) as error:
        _ready(document)  # the screens themselves are fine
        message = error.message if isinstance(error, usage.AllowanceUsedUp) else AI_UNAVAILABLE
        raise JobFailure(message) from error
    _ready(document)
    ideas = ScreenIdea.objects.filter(screen__source=document).count()
    flows = UserFlow.objects.filter(source=document).count()
    job.set_progress(
        total,
        total,
        f"{ideas} {'idea' if ideas == 1 else 'ideas'} and "
        f"{flows} {'flow' if flows == 1 else 'flows'}.",
    )


def _read_batch(document: SourceDocument, job, batch: list[Screen]) -> None:
    by_label = {s.label: s for s in batch}
    listing = "\n".join(f"[{s.label}] {s.name}" for s in batch)
    result = client.run(
        DRAFT_SCREEN_IDEAS,
        org_id=document.org_id,
        document=f"{services.TEST_DATA_NOTICE}\n\n{listing}",
        existing=[],
        source_id=document.pk,
        job_id=job.pk,
        images=tuple(_media(s) for s in batch),
    )
    kept, dropped = checks.check_screen_ideas(result.reply["screens"], set(by_label))
    client.record_drops(result.call, dropped)
    for label, found in kept.items():
        screen = by_label[label]
        if found["purpose"]:
            screen.purpose = found["purpose"]
            screen.save(update_fields=["purpose", "updated_at"])
        for idea in found["ideas"]:
            ScreenIdea.objects.create(
                org_id=document.org_id,
                screen=screen,
                title=idea["title"],
                kind=idea["kind"],
                steps=idea["steps"],
                expected=idea["expected"].strip(),
                region=idea.get("region"),
                assumption=bool(idea.get("assumption")),
                call_id=result.call.pk,
            )


def _draft_flows(document: SourceDocument, job, screens: list[Screen]) -> None:
    if len(screens) < 2 or UserFlow.objects.filter(source=document).exists():
        return
    for screen in screens:
        screen.refresh_from_db(fields=["purpose"])
    by_label = {s.label: s for s in screens}
    listing = "\n".join(f"[{s.label}] {s.name}: {s.purpose}" for s in screens)
    result = client.run(
        DRAFT_FLOWS,
        org_id=document.org_id,
        document=listing,
        existing=[],
        source_id=document.pk,
        job_id=job.pk,
    )
    kept, dropped = checks.check_flows(result.reply["flows"], set(by_label))
    client.record_drops(result.call, dropped)
    for flow in kept:
        UserFlow.objects.create(
            org_id=document.org_id,
            source=document,
            name=flow["name"],
            steps=[
                {
                    "screen_id": str(by_label[step["screen"]].pk),
                    "action": step["action"].strip()[:200],
                }
                for step in flow["steps"]
            ],
            call_id=result.call.pk,
        )
