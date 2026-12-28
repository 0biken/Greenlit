"""Every email wears the Greenlit design and points at the public address."""

import pytest
from allauth.core.context import request_context
from django.core import mail
from django.test import RequestFactory

from apps.core.auth_adapter import AccountAdapter
from apps.core.email import render_html, send_transactional_email
from apps.core.models import User

SITE = "https://greenlit.example"


@pytest.fixture(autouse=True)
def public_address(settings):
    settings.FRONTEND_URL = SITE


def html_of(message) -> str:
    (alternative,) = message.alternatives
    assert alternative.mimetype == "text/html"
    return alternative.content


def test_the_one_link_becomes_a_button_named_for_where_it_goes():
    html = render_html("Join", f"Ada invited you.\n\nAccept the invitation: {SITE}/invite/abc_1")

    assert f'href="{SITE}/invite/abc_1"' in html
    assert "Accept invitation</a>" in html
    assert "Accept the invitation:" in html
    assert "Ship with proof." in html


def test_several_links_stay_in_the_text():
    html = render_html("Reminders", f"Bug 1\n{SITE}/lab/bugs/1\nRun 1\n{SITE}/lab/runs/1")

    assert f'<a href="{SITE}/lab/bugs/1"' in html
    assert f'<a href="{SITE}/lab/runs/1"' in html
    assert "If the button does not work" not in html


def test_words_people_typed_are_escaped_and_their_links_are_not_clickable():
    send_transactional_email(
        "Notice",
        "<b>Org</b> https://evil.example/steal\n\nhttps://greenlit.example.evil.example/x",
        "qa@example.test",
    )

    html = html_of(mail.outbox[-1])
    assert "&lt;b&gt;Org&lt;/b&gt;" in html
    assert 'href="https://evil.example' not in html
    assert 'href="https://greenlit.example.evil.example' not in html


@pytest.mark.parametrize(
    "template, extra",
    [
        ("email_confirmation", {"activate_url": f"{SITE}/verify-email/k3y"}),
        ("email_confirmation_signup", {"activate_url": f"{SITE}/verify-email/k3y"}),
        ("password_reset_key", {"password_reset_url": f"{SITE}/reset-password/k3y"}),
        ("account_already_exists", {"password_reset_url": f"{SITE}/reset-password"}),
        ("unknown_account", {"signup_url": f"{SITE}/sign-up"}),
        ("password_changed", {"ip": "203.0.113.5", "user_agent": "Test", "timestamp": "now"}),
    ],
)
@pytest.mark.django_db
def test_account_emails_are_designed_and_never_mention_localhost(template, extra):
    user = User.objects.create_user("new@example.test", "x" * 14)
    with request_context(RequestFactory().get("/", HTTP_HOST="localhost")):
        AccountAdapter().send_mail(f"account/email/{template}", user.email, {"user": user, **extra})

    message = mail.outbox[-1]
    everything = message.subject + message.body + html_of(message)
    assert "localhost" not in everything
    assert "Hello from" not in message.body
    assert "greenlit&#10003;" not in message.body
    assert "Ship with proof." in html_of(message)
    for url in (value for key, value in extra.items() if key.endswith("_url")):
        assert url in message.body
        assert f'href="{url}"' in html_of(message)
