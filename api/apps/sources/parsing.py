"""Read the text out of a source document, keeping where each page and section sits (M2-02).

Every parser returns a `Parsed`: the whole text, page offsets into it and section offsets into
it (plus extracted embedded images when `extract_images=True`, M7-04/M7-05). Nothing here calls
the network or the AI; a file that cannot be read raises `Unreadable` with a message for the
person who uploaded it.
"""

import hashlib
import io
import re
from dataclasses import dataclass, field
from typing import IO

MAX_PAGES = 200  # AI §8 input limit for a PRD
PASTED_PAGE_CHARS = 3000  # pasted text has no pages; this is what "a page" means for its limit
SECTION_CHARS = 12_000  # a section longer than this is cut at a paragraph, to keep requests small
MAX_EMBEDDED_IMAGES = 20
MIN_EMBEDDED_IMAGE_BYTES = 64

_HEADING = re.compile(r"^(#{1,6})[ \t]+(.+?)[ \t#]*$", re.MULTILINE)
_DOCX_EMBED_ATTR = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed"


class Unreadable(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


@dataclass
class ExtractedImage:
    data: bytes
    ext: str  # "png", "jpg", "webp"
    page: int
    position: int


@dataclass
class Parsed:
    text: str
    pages: list[dict] = field(default_factory=list)
    sections: list[dict] = field(default_factory=list)
    images: list[ExtractedImage] = field(default_factory=list)


def page_of(pages: list[dict], position: int) -> int:
    for page in pages:
        if page["start"] <= position < page["end"]:
            return page["page"]
    return pages[-1]["page"] if pages else 1


def _normalize_image(blob: bytes) -> tuple[bytes, str] | None:
    if len(blob) < MIN_EMBEDDED_IMAGE_BYTES:
        return None
    if blob.startswith(b"\x89PNG\r\n\x1a\n"):
        return blob, "png"
    if blob.startswith(b"\xff\xd8\xff"):
        return blob, "jpg"
    if len(blob) >= 12 and blob[:4] == b"RIFF" and blob[8:12] == b"WEBP":
        return blob, "webp"
    try:
        from PIL import Image

        with Image.open(io.BytesIO(blob)) as img:
            if img.width < 2 or img.height < 2:
                return None
            out = io.BytesIO()
            converted = img.convert("RGBA") if img.mode not in ("RGB", "RGBA", "L") else img
            converted.save(out, format="PNG")
            return out.getvalue(), "png"
    except Exception:  # noqa: BLE001
        return None


def _extract_pdf_image(img_meta: dict) -> tuple[bytes, str] | None:
    stream = img_meta.get("stream")
    if stream is None:
        return None
    try:
        raw = stream.get_rawdata()
    except Exception:  # noqa: BLE001
        raw = b""
    if raw:
        if raw.startswith(b"\x89PNG\r\n\x1a\n"):
            return _normalize_image(raw)
        if raw.startswith(b"\xff\xd8\xff"):
            return _normalize_image(raw)

    try:
        data = stream.get_data()
    except Exception:  # noqa: BLE001
        return None
    direct = _normalize_image(data)
    if direct is not None:
        return direct

    try:
        from PIL import Image

        srcsize = img_meta.get("srcsize") or (
            stream.attrs.get("Width"),
            stream.attrs.get("Height"),
        )
        width, height = int(srcsize[0] or 0), int(srcsize[1] or 0)
        if width < 2 or height < 2:
            return None
        cs = repr(stream.attrs.get("ColorSpace", ""))
        if "Gray" in cs:
            mode = "L"
        elif "CMYK" in cs:
            mode = "CMYK"
        else:
            mode = "RGB"
        decoded = Image.frombytes(mode, (width, height), data)
        if mode != "RGB":
            decoded = decoded.convert("RGB")
        out = io.BytesIO()
        decoded.save(out, format="PNG")
        return _normalize_image(out.getvalue())
    except Exception:  # noqa: BLE001
        return None


def _collect_docx_blips(
    block, document, position: int, seen_hashes: set[str], raw_images: list[tuple[bytes, str, int]]
) -> None:
    if len(raw_images) >= MAX_EMBEDDED_IMAGES:
        return
    for blip in block.xpath(".//*[local-name()='blip']"):
        if len(raw_images) >= MAX_EMBEDDED_IMAGES:
            break
        rid = blip.get(_DOCX_EMBED_ATTR)
        if not rid:
            continue
        part = document.part.related_parts.get(rid)
        if part is None:
            continue
        normalized = _normalize_image(getattr(part, "blob", b""))
        if normalized is None:
            continue
        img_bytes, ext = normalized
        digest = hashlib.sha256(img_bytes).hexdigest()
        if digest in seen_hashes:
            continue
        seen_hashes.add(digest)
        raw_images.append((img_bytes, ext, position))


def _split_long(heading: str, start: int, end: int, text: str) -> list[tuple[str, int, int]]:
    """Cut a long stretch into parts that end at a paragraph break where there is one."""
    parts = []
    while end - start > SECTION_CHARS:
        cut = text.rfind("\n\n", start, start + SECTION_CHARS)
        cut = cut if cut > start else start + SECTION_CHARS
        parts.append((heading, start, cut))
        start = cut
    parts.append((heading, start, end))
    return parts


def _sections(text: str, pages: list[dict], marks: list[tuple[int, str]]) -> list[dict]:
    """`marks` are (position, heading) where each section starts, in order."""
    if not marks or marks[0][0] > 0:
        marks = [(0, ""), *marks]
    out = []
    for (start, heading), (end, _) in zip(marks, [*marks[1:], (len(text), "")], strict=True):
        for name, a, b in _split_long(heading, start, end, text):
            if text[a:b].strip():
                out.append({"heading": name, "page": page_of(pages, a), "start": a, "end": b})
    return out


def parse_text(text: str) -> Parsed:
    """Plain text or Markdown. Markdown headings (`#`) start sections."""
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        raise Unreadable("There is no text in this document.")
    pages = [{"page": 1, "start": 0, "end": len(text)}]
    marks = [(m.start(), m.group(2).strip()) for m in _HEADING.finditer(text)]
    return Parsed(text, pages, _sections(text, pages, marks))


def parse_pdf(handle: IO[bytes], *, extract_images: bool = False) -> Parsed:
    import pdfplumber

    raw_page_images: list[tuple[bytes, str, int]] = []
    seen_hashes: set[str] = set()
    try:
        with pdfplumber.open(handle) as pdf:  # type: ignore[arg-type]
            if len(pdf.pages) > MAX_PAGES:
                raise Unreadable(
                    f"This document has {len(pdf.pages)} pages. The limit is {MAX_PAGES}."
                )
            texts = []
            for page_number, page in enumerate(pdf.pages, start=1):
                texts.append((page.extract_text() or "").strip())
                if extract_images and len(raw_page_images) < MAX_EMBEDDED_IMAGES:
                    for img_meta in page.images:
                        if len(raw_page_images) >= MAX_EMBEDDED_IMAGES:
                            break
                        extracted = _extract_pdf_image(img_meta)
                        if extracted is None:
                            continue
                        img_bytes, ext = extracted
                        digest = hashlib.sha256(img_bytes).hexdigest()
                        if digest in seen_hashes:
                            continue
                        seen_hashes.add(digest)
                        raw_page_images.append((img_bytes, ext, page_number))
    except Unreadable:
        raise
    except Exception as error:  # noqa: BLE001 (a damaged PDF can fail in many ways)
        raise Unreadable(
            "This PDF could not be read. Export it again, or paste the text."
        ) from error
    if not any(texts):
        raise Unreadable("This PDF has no text Greenlit can read. Paste the text instead.")
    text, pages = "", []
    for number, page_text in enumerate(texts, start=1):
        start = len(text)
        text += page_text + "\n\n"
        pages.append({"page": number, "start": start, "end": len(text)})
    # A PDF's headings cannot be told from its body reliably, so each page is a section.
    marks = [(p["start"], f"Page {p['page']}") for p in pages]
    images = [
        ExtractedImage(data=img_bytes, ext=ext, page=page_no, position=pages[page_no - 1]["start"])
        for img_bytes, ext, page_no in raw_page_images
        if 1 <= page_no <= len(pages)
    ]
    return Parsed(text, pages, _sections(text, pages, marks), images)


def parse_docx(handle: IO[bytes], *, extract_images: bool = False) -> Parsed:
    import docx

    try:
        document = docx.Document(handle)
    except Exception as error:  # noqa: BLE001
        raise Unreadable(
            "This DOCX could not be read. Save it again, or paste the text."
        ) from error
    text, marks = "", []
    raw_images: list[tuple[bytes, str, int]] = []
    seen_hashes: set[str] = set()
    for block in document.element.body.iterchildren():
        if block.tag.endswith("}p"):
            from docx.text.paragraph import Paragraph

            if extract_images:
                _collect_docx_blips(block, document, len(text), seen_hashes, raw_images)
            paragraph = Paragraph(block, document)
            line = paragraph.text.strip()
            if line:
                style = paragraph.style.name if paragraph.style else ""
                if (style or "").lower().startswith(("heading", "title")):
                    marks.append((len(text), line))
                text += line + "\n\n"
        elif block.tag.endswith("}tbl"):
            from docx.table import Table

            if extract_images:
                _collect_docx_blips(block, document, len(text), seen_hashes, raw_images)
            table = Table(block, document)
            for row in table.rows:
                cells = [" / ".join(cell.text.splitlines()).strip() for cell in row.cells]
                line = " | ".join(cell for cell in cells if cell)
                if line:
                    text += line + "\n\n"
    if not text.strip():
        raise Unreadable("There is no text in this document.")
    # Word does not store page breaks in a way that survives reading; pages are by length.
    pages = [
        {"page": i + 1, "start": start, "end": min(start + PASTED_PAGE_CHARS, len(text))}
        for i, start in enumerate(range(0, len(text), PASTED_PAGE_CHARS))
    ]
    if len(pages) > MAX_PAGES:
        raise Unreadable(f"This document is too long. The limit is about {MAX_PAGES} pages.")
    images = [
        ExtractedImage(data=img_bytes, ext=ext, page=page_of(pages, pos), position=pos)
        for img_bytes, ext, pos in raw_images
    ]
    return Parsed(text, pages, _sections(text, pages, marks), images)


def parse_file(handle: IO[bytes], detected_type: str, *, extract_images: bool = False) -> Parsed:
    if detected_type == "pdf":
        return parse_pdf(handle, extract_images=extract_images)
    if detected_type == "docx":
        return parse_docx(handle, extract_images=extract_images)
    if detected_type in ("markdown", "text"):
        try:
            return parse_text(handle.read().decode("utf-8"))
        except UnicodeDecodeError as error:
            raise Unreadable(
                "This file is not UTF-8 text. Save it as UTF-8, or paste the text."
            ) from error
    raise Unreadable("This file type cannot be read as a document.")
