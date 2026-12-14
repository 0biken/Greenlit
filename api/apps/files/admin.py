"""Metadata-only Django admin registrations for file storage (AP-02).

`original_name` and `storage_key` are omitted and no download links are exposed.
"""

from apps.core.admin_site import ScopedTenantAdmin, greenlit_admin_site
from apps.files.models import StoredFile


class StoredFileAdmin(ScopedTenantAdmin):
    list_display = (
        "id",
        "org_id",
        "kind",
        "detected_type",
        "size_bytes",
        "state",
        "rejection_reason",
        "available_at",
        "created_at",
    )
    search_fields = ("kind", "sha256")
    list_filter = ("kind", "state", "detected_type")
    ordering = ("-created_at",)
    fields = (
        "id",
        "org_id",
        "kind",
        "declared_mime",
        "detected_type",
        "size_bytes",
        "sha256",
        "state",
        "rejection_reason",
        "available_at",
        "created_at",
    )
    readonly_fields = fields

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


greenlit_admin_site.register(StoredFile, StoredFileAdmin)
