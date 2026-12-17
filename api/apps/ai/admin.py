"""Metadata-only Django admin registrations for AI metering (AP-02).

`reply` and `gaps` are intentionally excluded so operators never see customer document text
or model outputs.
"""

from apps.ai.models import AiCall
from apps.core.admin_site import ScopedTenantAdmin, greenlit_admin_site


class AiCallAdmin(ScopedTenantAdmin):
    list_display = (
        "id",
        "org_id",
        "feature",
        "model",
        "prompt_version",
        "outcome",
        "tokens_in",
        "tokens_out",
        "cost_usd",
        "duration_ms",
        "created_at",
    )
    search_fields = ("feature", "model", "input_hash")
    list_filter = ("feature", "outcome", "model")
    ordering = ("-created_at",)
    fields = (
        "id",
        "org_id",
        "feature",
        "model",
        "prompt_version",
        "input_hash",
        "outcome",
        "tokens_in",
        "tokens_out",
        "cost_usd",
        "duration_ms",
        "source_id",
        "job_id",
        "created_at",
    )
    readonly_fields = fields

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


greenlit_admin_site.register(AiCall, AiCallAdmin)
