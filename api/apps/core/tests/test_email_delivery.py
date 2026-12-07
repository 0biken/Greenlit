"""Provider delivery events and the transactional email wrapper (D-009)."""

from datetime import timedelta
from types import SimpleNamespace

import pytest
from django.core import mail
from django.utils import timezone

from apps.core.email import send_transactional_email
from apps.core.models import User
from apps.core.signals import record_brevo_delivery_issue
from apps.inbox import reminders

pytestmark = pytest.mark.django_db


def event(event_type, recipient, *, reject_reason=None, timestamp=None):
    return SimpleNamespace(
        event_type=event_type,
        recipient=recipient,
        reject_reason=reject_reason,
        timestamp=timestamp,
    )


def test_brevo_permanent_failure_marks_only_the_matching_current_address():
    user = User.objects.create_user("qa@example.test", "x" * 14)

    record_brevo_delivery_issue(None, event("bounced", "QA@example.test"), "Brevo")

    user.refresh_from_db()
    assert user.notification_email_undeliverable
    assert user.email_delivery_issue == "bounced"
    assert user.email_delivery_issue_at is not None

    user.email = "new@example.test"
    user.save(update_fields=["email"])
    assert not user.notification_email_undeliverable


@pytest.mark.parametrize(
    ("esp_name", "event_type", "reject_reason"),
    [
        ("Postmark", "bounced", None),
        ("Brevo", "deferred", None),
        ("Brevo", "rejected", "other"),
    ],
)
def test_nonpermanent_or_other_provider_events_do_not_block_email(
    esp_name, event_type, reject_reason
):
    user = User.objects.create_user("qa@example.test", "x" * 14)

    record_brevo_delivery_issue(
        None,
        event(event_type, user.email, reject_reason=reject_reason),
        esp_name,
    )

    user.refresh_from_db()
    assert not user.notification_email_undeliverable


def test_older_delivery_event_does_not_replace_a_newer_issue():
    user = User.objects.create_user("qa@example.test", "x" * 14)
    now = timezone.now()
    record_brevo_delivery_issue(None, event("bounced", user.email, timestamp=now), "Brevo")

    record_brevo_delivery_issue(
        None,
        event("complained", user.email, timestamp=now - timedelta(minutes=1)),
        "Brevo",
    )

    user.refresh_from_db()
    assert user.email_delivery_issue == "bounced"


def test_product_email_has_plain_text_and_escaped_html_alternatives():
    mail.outbox.clear()
    send_transactional_email("Notice", "A <safe> title\nhttps://example.test", "qa@example.test")

    message = mail.outbox[-1]
    assert message.body == "A <safe> title\nhttps://example.test"
    alternative = message.alternatives[0]
    assert alternative.mimetype == "text/html"
    html = alternative.content
    assert "A &lt;safe&gt; title" in html
    assert "https://example.test" in html


def test_known_undeliverable_address_is_not_retried_for_reminders(monkeypatch):
    user = User.objects.create_user("qa@example.test", "x" * 14)
    user.email_delivery_blocked_address = user.email
    user.save(update_fields=["email_delivery_blocked_address"])

    def unexpected_send(*args, **kwargs):
        raise AssertionError("known-undeliverable address should not be sent again")

    monkeypatch.setattr(reminders, "send_transactional_email", unexpected_send)
    reminders._send(user, "Reminder", ["A safe reminder."])
