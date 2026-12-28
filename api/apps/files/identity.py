"""Organisation logos and member photos (UI-6, docs/files.md).

These are the only uploads shown inside the app, so the bytes someone sends are never kept. The
original is scanned, decoded and redrawn as a new 256 x 256 WebP, which leaves behind its name,
location and other hidden details, and anything that was not a picture.

An image belongs to one organisation. Someone in two organisations has a photo in each, so no
image crosses from one tenant to another. Replaced and removed images are deleted at once, not
kept for 30 days like records: they are personal, and nothing refers to them.
"""

import io
import logging
import uuid
from collections.abc import Iterable
from typing import IO

from django.db import transaction
from PIL import Image, ImageOps

from apps.core import audit
from apps.core.models import Organisation, User
from apps.core.services import ServiceError
from apps.files import scanner
from apps.files.models import IdentityImage, IdentityKind
from apps.files.storage import get_storage
from apps.files.types import MB, identify

logger = logging.getLogger(__name__)

MAX_BYTES = 5 * MB
MAX_PIXELS = 40_000_000
SIZE = 256
MIME = "image/webp"
FORMATS = ("PNG", "JPEG", "WEBP")

UNSUPPORTED = "Use a PNG, JPEG or WebP picture."
TOO_LARGE = "This picture is over 5 MB. Choose a smaller one."

AUDIT_NAME = {
    IdentityKind.ORG_LOGO: ("organisation.logo", "organisation"),
    IdentityKind.MEMBER_PHOTO: ("member.photo", "user"),
}


def _redraw(file: IO[bytes]) -> bytes:
    """The picture as a new square WebP. Refuses what cannot be opened or is too big to decode."""
    unreadable = ServiceError(
        "This picture could not be read. Try saving it again, or choose another.",
        code="unreadable",
    )
    too_many = ServiceError(
        "This picture has too many pixels. Choose one under 40 megapixels.",
        code="too_many_pixels",
    )
    try:
        # Opening reads the header only, so the size is known before anything is decoded.
        with Image.open(file, formats=FORMATS) as image:
            if image.width * image.height > MAX_PIXELS:
                raise too_many
            image.draft("RGB", (SIZE * 2, SIZE * 2))  # lets a large JPEG decode at a smaller size
            has_alpha = image.has_transparency_data
            # Shrink first: each copy below would otherwise be as big as the original.
            factor = min(image.size) // (SIZE * 2)
            shrinks = image.mode in ("RGB", "RGBA", "L", "LA", "CMYK")
            small = image.reduce(factor) if shrinks and factor > 1 else image
            upright = ImageOps.exif_transpose(small).convert("RGBA" if has_alpha else "RGB")
            square = ImageOps.fit(upright, (SIZE, SIZE), Image.Resampling.LANCZOS)
    except Image.DecompressionBombError as error:
        raise too_many from error
    except ServiceError:
        raise
    except Exception as error:  # a damaged file can trip the decoder in many ways
        raise unreadable from error

    # A new picture holding only the pixels: Pillow would otherwise carry over a colour profile.
    clean = Image.new(square.mode, square.size)
    clean.paste(square)
    out = io.BytesIO()
    clean.save(out, format="WEBP", quality=85, method=4)
    return out.getvalue()


def _check_and_redraw(upload: IO[bytes], size: int) -> bytes:
    if size <= 0:
        raise ServiceError("The file is empty.", code="empty")
    if size > MAX_BYTES:
        raise ServiceError(TOO_LARGE, code="too_large")
    if identify(upload, "") not in ("png", "jpeg", "webp"):
        raise ServiceError(UNSUPPORTED, code="unsupported_type")
    if scanner.is_infected(upload):  # ScannerUnavailable: the caller answers 503
        raise ServiceError("This file failed the malware scan.", code="infected")
    upload.seek(0)
    return _redraw(upload)


def _current(org_id: uuid.UUID, kind: str, user: User | None):
    return IdentityImage.all_objects.filter(org_id=org_id, kind=kind, user=user)


def _delete_file(key: str) -> None:
    """A failed delete leaves a file nothing points at, so it is logged by key and not raised."""
    try:
        get_storage().delete(key)
    except Exception:
        logger.exception("identity: storage delete failed", extra={"key": key})


def _drop(org_id: uuid.UUID, kind: str, user: User | None) -> IdentityImage | None:
    """Remove the current row now, and its file once that is certain."""
    old = _current(org_id, kind, user).first()
    if old is None:
        return None
    key = old.storage_key
    _current(org_id, kind, user).delete()
    transaction.on_commit(lambda: _delete_file(key))
    return old


def set_image(
    org_id: uuid.UUID, kind: str, user: User | None, upload: IO[bytes], size: int, actor: User
) -> IdentityImage:
    """Check, redraw and store a logo (`user` is None) or someone's photo, replacing any before."""
    data = _check_and_redraw(upload, size)
    image_id = uuid.uuid4()
    key = f"{org_id}/identity/{image_id}.webp"
    name, target_type = AUDIT_NAME[IdentityKind(kind)]
    try:
        with transaction.atomic():
            # Two uploads at once take turns, so the second replaces the first.
            Organisation.objects.select_for_update().get(pk=org_id)
            old = _drop(org_id, kind, user)
            image = IdentityImage.objects.create(
                id=image_id,
                org_id=org_id,
                kind=kind,
                user=user,
                storage_key=key,
                size_bytes=len(data),
                created_by=actor,
            )
            get_storage().put_bytes(key, data)
            audit.record(
                f"{name}_set",
                target_type,
                user.pk if user else org_id,
                actor=actor,
                before={"image": str(old.pk)} if old else {},
                after={"image": str(image_id)},
            )
    except Exception:
        _delete_file(key)
        raise
    return image


def remove_image(org_id: uuid.UUID, kind: str, user: User | None, actor: User) -> None:
    """Take a logo or photo down. Safe to call when there is none."""
    with transaction.atomic():
        old = _drop(org_id, kind, user)
        if old is None:
            return
        name, target_type = AUDIT_NAME[IdentityKind(kind)]
        audit.record(
            f"{name}_removed",
            target_type,
            user.pk if user else org_id,
            actor=actor,
            before={"image": str(old.pk)},
        )


def _link(storage_key: str) -> str:
    """Valid for 15 minutes, like every other file link."""
    return get_storage().download_url(storage_key, "picture.webp", MIME)


def logo_url(org_id: uuid.UUID) -> str | None:
    row = IdentityImage.objects.filter(org_id=org_id, kind=IdentityKind.ORG_LOGO).first()
    return _link(row.storage_key) if row else None


def photo_urls(user_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, str]:
    """Links to the photos these people added to the organisation in scope, in one query."""
    rows = IdentityImage.objects.filter(
        kind=IdentityKind.MEMBER_PHOTO, user_id__in=list(user_ids)
    ).values_list("user_id", "storage_key")
    return {user_id: _link(key) for user_id, key in rows}


def all_keys(org_id: uuid.UUID) -> list[str]:
    """Where every image of an organisation is stored, for when it is erased."""
    return list(
        IdentityImage.all_objects.filter(org_id=org_id).values_list("storage_key", flat=True)
    )
