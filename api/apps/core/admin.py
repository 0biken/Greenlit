"""Metadata-only Django admin registrations for core models (AP-02)."""

from django.contrib.auth.models import Group

from apps.core.admin_site import AuditedModelAdmin, ScopedTenantAdmin, greenlit_admin_site
from apps.core.models import Job, Organisation, OrgRegistry, StaffAuditEvent, User


class UserAdmin(AuditedModelAdmin):
    list_display = (
        "email",
        "name",
        "is_active",
        "is_staff",
        "is_superuser",
        "auth_provider",
        "email_delivery_issue",
        "created_at",
    )
    search_fields = ("email", "name")
    list_filter = ("is_active", "is_staff", "is_superuser", "auth_provider")
    ordering = ("-created_at",)
    fields = (
        "id",
        "email",
        "name",
        "is_active",
        "is_staff",
        "is_superuser",
        "groups",
        "auth_provider",
        "time_zone",
        "email_delivery_blocked_address",
        "email_delivery_issue",
        "email_delivery_issue_at",
        "created_at",
        "updated_at",
    )
    readonly_fields = ("id", "auth_provider", "email_delivery_issue_at", "created_at", "updated_at")
    filter_horizontal = ("groups",)

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class GroupAdmin(AuditedModelAdmin):
    list_display = ("name",)
    search_fields = ("name",)
    fields = ("name",)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class OrgRegistryAdmin(AuditedModelAdmin):
    list_display = ("organisation_id",)
    search_fields = ("organisation_id",)
    readonly_fields = ("organisation_id",)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class StaffAuditEventAdmin(AuditedModelAdmin):
    list_display = ("at", "actor", "action", "target_type", "target_id", "target_org_id", "reason")
    search_fields = ("action", "target_type", "target_id", "reason")
    list_filter = ("action", "target_type")
    ordering = ("-at",)
    readonly_fields = (
        "id",
        "actor",
        "action",
        "target_type",
        "target_id",
        "target_org_id",
        "reason",
        "before",
        "after",
        "at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class OrganisationAdmin(ScopedTenantAdmin):
    list_display = (
        "id",
        "name",
        "slug",
        "plan_tier",
        "ai_allowance",
        "ai_enabled",
        "storage_limit_bytes",
        "is_comped",
        "suspended_at",
        "deleted_at",
    )
    search_fields = ("name", "slug")
    fields = (
        "id",
        "name",
        "slug",
        "plan_tier",
        "ai_allowance",
        "ai_enabled",
        "storage_limit_bytes",
        "is_comped",
        "suspended_at",
        "created_at",
        "updated_at",
        "deleted_at",
    )
    readonly_fields = ("id", "created_at", "updated_at", "deleted_at")

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class JobAdmin(ScopedTenantAdmin):
    list_display = (
        "id",
        "org_id",
        "kind",
        "state",
        "attempts",
        "error",
        "created_at",
        "started_at",
        "finished_at",
    )
    search_fields = ("kind", "error")
    list_filter = ("state", "kind")
    ordering = ("-created_at",)
    fields = (
        "id",
        "org_id",
        "kind",
        "state",
        "attempts",
        "error",
        "created_at",
        "started_at",
        "finished_at",
    )
    readonly_fields = fields

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


greenlit_admin_site.register(User, UserAdmin)
greenlit_admin_site.register(Group, GroupAdmin)
greenlit_admin_site.register(OrgRegistry, OrgRegistryAdmin)
greenlit_admin_site.register(StaffAuditEvent, StaffAuditEventAdmin)
greenlit_admin_site.register(Organisation, OrganisationAdmin)
greenlit_admin_site.register(Job, JobAdmin)
