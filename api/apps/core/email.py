"""Transactional product email shared by account, inbox and AI notifications.

Every message is written once, as plain text. `render_html` lays that same text out in the
Greenlit design, so the two versions can never say different things.
"""

import re
from urllib.parse import urlparse

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string

# What the button says, by where the link goes. Anything else opens the app.
BUTTON_LABELS = {
    "verify-email": "Confirm email address",
    "reset-password": "Reset password",
    "invite": "Accept invitation",
    "sign-up": "Create account",
}
_URL = re.compile(r"(https?://[^\s<>\"']+?)(?=[.,;:)]?(?:\s|$))")
_SUBJECT_PREFIX = re.compile(r"^\[[^\]]*\]\s*")


def _is_ours(url: str) -> bool:
    """Only links to this app are made clickable.

    Bodies carry words people typed (organisation names, bug titles), and a branded email must not
    turn a stranger's address into a link that looks like it came from Greenlit.
    """
    ours, theirs = urlparse(settings.FRONTEND_URL), urlparse(url)
    return (theirs.scheme, theirs.netloc) == (ours.scheme, ours.netloc)


def _button(url: str) -> dict:
    first = urlparse(url).path.strip("/").split("/")[0]
    return {"url": url, "label": BUTTON_LABELS.get(first, "Open Greenlit")}


def _lines(text: str) -> list[list[dict]]:
    """Split a paragraph into lines of plain-text and link parts; the template escapes both."""
    lines = []
    for line in text.split("\n"):
        parts = []
        for index, piece in enumerate(_URL.split(line)):
            if piece:
                parts.append({"text": piece, "link": bool(index % 2) and _is_ours(piece)})
        lines.append(parts)
    return lines


def render_html(subject: str, body: str) -> str:
    body = body.replace("\r\n", "\n").strip()
    links = [url for url in _URL.findall(body) if _is_ours(url)]
    # One link that ends its line is what the email is asking for, so it becomes the button.
    action = None
    if len(links) == 1 and re.search(re.escape(links[0]) + r"[ \t]*$", body, re.MULTILINE):
        action = _button(links[0])

    blocks: list[dict] = []
    for paragraph in re.split(r"\n\s*\n", body):
        if action and action["url"] in paragraph:
            before, _, after = paragraph.partition(action["url"])
            if before.strip():
                blocks.append({"lines": _lines(before.strip())})
            blocks.append({"button": action})
            if after.strip():
                blocks.append({"lines": _lines(after.strip())})
        else:
            blocks.append({"lines": _lines(paragraph)})

    frontend = settings.FRONTEND_URL.rstrip("/")
    return render_to_string(
        "greenlit/email.html",
        {
            "heading": _SUBJECT_PREFIX.sub("", subject),
            "blocks": blocks,
            "action": action,
            "home_url": frontend,
            "home_name": urlparse(frontend).netloc,
        },
    )


def send_transactional_email(subject: str, body: str, recipient: str) -> int:
    """Send both plain-text and escaped HTML versions of a product email."""
    message = EmailMultiAlternatives(subject, body, None, [recipient])
    message.attach_alternative(render_html(subject, body), "text/html")
    return message.send()
