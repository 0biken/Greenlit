"""Global operator/platform tables for the Admin Portal (AP-07, AP-08).

Neither model is a `TenantModel` and neither uses a column named `org_id`, so PostgreSQL
tenant-table auto-discovery in the isolation suite keeps treating only actual tenant tables
as RLS-scoped. Cross-org writes and reads happen explicitly under `target_org_id`.
"""

import uuid

from django.conf import settings
from django.db import models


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
