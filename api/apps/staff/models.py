"""Global operator/platform tables for the Admin Portal (AP-07, AP-08).

Neither model is a `TenantModel` and neither uses a column named `org_id`, so PostgreSQL
tenant-table auto-discovery in the isolation suite keeps treating only actual tenant tables
as RLS-scoped. Cross-org writes and reads happen explicitly under `target_org_id`.
"""

import uuid

from django.conf import settings
from django.db import models
from django.db.models.functions import Lower


class OrgUsageRollup(models.Model):
    """Hourly rollup of one organisation's monthly AI usage and stored file bytes (M9-09)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    target_org_id = models.UUIDField(db_index=True)
    period_month = models.CharField(max_length=7)  # YYYY-MM
    tokens_in = models.BigIntegerField(default=0)
    tokens_out = models.BigIntegerField(default=0)
    cost_usd = models.DecimalField(max_digits=12, decimal_places=6, default=0)
    call_count = models.PositiveIntegerField(default=0)
    failed_count = models.PositiveIntegerField(default=0)
    storage_bytes = models.BigIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["target_org_id", "period_month"], name="one_rollup_per_org_month"
            )
        ]


class OrgFeatureFlag(models.Model):
    """Per-organisation module flag override (AP-08)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    target_org_id = models.UUIDField(db_index=True)
    flag = models.CharField(max_length=32)
    enabled = models.BooleanField()
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="+"
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["target_org_id", "flag"], name="one_flag_override_per_org"
            )
        ]


class BetaTeamType(models.TextChoices):
    AGENCY = "agency", "Agency or studio"
    IN_HOUSE = "in_house", "In-house team"
    OTHER = "other", "Something else"


class BetaStatus(models.TextChoices):
    WAITING = "waiting", "Waiting"
    ACCEPTED = "accepted", "Accepted"
    DECLINED = "declined", "Declined"


class BetaApplication(models.Model):
    """One request to join the beta, sent from the public /beta page.

    Applicants have no account and no organisation, so this is a platform table: no `org_id`,
    no row-level security, and read only by staff, in the Admin Portal and Django admin.

    The applicant's answers never change. Staff decide on the request, so the app role may update
    the decision fields only; `target_org_id` is the organisation an acceptance created.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120)
    email = models.EmailField()
    company = models.CharField(max_length=160)
    team_type = models.CharField(max_length=16, choices=BetaTeamType.choices)
    note = models.TextField(blank=True, max_length=1000)
    created_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(
        max_length=16,
        choices=BetaStatus.choices,
        default=BetaStatus.WAITING,
        # In the database too: the previous release keeps saving applications during a deploy.
        db_default=BetaStatus.WAITING.value,
        db_index=True,
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="+",
    )
    target_org_id = models.UUIDField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(Lower("email"), name="one_beta_application_per_email")
        ]

    def __str__(self) -> str:
        # An ID, not a name: Django admin copies this into messages and page titles.
        return f"Beta application {self.pk}"
