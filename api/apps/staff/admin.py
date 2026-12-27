"""Django admin for platform tables owned by the staff app."""

from apps.core.admin_site import AuditedModelAdmin, greenlit_admin_site
from apps.staff.models import BetaApplication


class BetaApplicationAdmin(AuditedModelAdmin):
    """Read and delete only. Deleting is how an applicant's request for removal is met, so the
    audit log records the ID and who deleted it, never the personal details."""

    list_display = ("created_at", "name", "email", "company", "team_type", "status")
    list_filter = ("status", "team_type")
    search_fields = ("name", "email", "company")
    ordering = ("-created_at",)
    readonly_fields = (
        "id",
        "name",
        "email",
        "company",
        "team_type",
        "note",
        "created_at",
        "status",
        "decided_at",
        "decided_by",
        "target_org_id",
    )
    audit_excluded_fields = (
        *AuditedModelAdmin.audit_excluded_fields,
        "name",
        "email",
        "company",
        "note",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


greenlit_admin_site.register(BetaApplication, BetaApplicationAdmin)
