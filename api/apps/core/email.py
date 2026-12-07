"""Transactional product email shared by account, inbox and AI notifications."""

from django.core.mail import EmailMultiAlternatives
from django.utils.html import linebreaks


def send_transactional_email(subject: str, body: str, recipient: str) -> int:
    """Send both plain-text and escaped HTML versions of a product email."""
    message = EmailMultiAlternatives(subject, body, None, [recipient])
    message.attach_alternative(
        f"<!doctype html><html><body>{linebreaks(body, autoescape=True)}</body></html>",
        "text/html",
    )
    return message.send()
