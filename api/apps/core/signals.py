import time

from anymail.signals import tracking
from django.contrib.auth.signals import user_logged_in
from django.db.models import F, Q
from django.dispatch import receiver
from django.utils import timezone

from apps.core.models import User


@receiver(user_logged_in)
def remember_login_time(sender, request, user, **kwargs) -> None:
    """Stamp the session at sign-in, so it can be ended after the 30-day maximum (SEC §3)."""
    if request is not None and hasattr(request, "session"):
        request.session["login_at"] = int(time.time())


@receiver(tracking)
def record_brevo_delivery_issue(sender, event, esp_name, **kwargs) -> None:
    """Record permanent delivery failures without retaining provider payloads or message text."""
    if esp_name.casefold() != "brevo":
        return

    event_type = getattr(event, "event_type", "")
    reason = None
    if event_type == "bounced":
        reason = "bounced"
    elif event_type == "complained":
        reason = "complained"
    elif event_type == "rejected" and getattr(event, "reject_reason", None) in {
        "invalid",
        "bounced",
        "blocked",
        "spam",
        "unsubscribed",
    }:
        reason = "blocked"

    recipient = getattr(event, "recipient", None)
    if reason is None or not isinstance(recipient, str) or not recipient.strip():
        return

    occurred_at = getattr(event, "timestamp", None) or timezone.now()
    User.objects.filter(email__iexact=recipient.strip()).filter(
        Q(email_delivery_issue_at__isnull=True) | Q(email_delivery_issue_at__lte=occurred_at)
    ).update(
        email_delivery_blocked_address=F("email"),
        email_delivery_issue=reason,
        email_delivery_issue_at=occurred_at,
        updated_at=timezone.now(),
    )
