"""Hardened Django Admin site for Phase 0 operator tooling (AP-02, AP-03).

Design invariants:
- Staff users (`is_staff=True`) must have TOTP enrolled when `ENFORCE_STAFF_MFA` is enabled.
- Mutations are recorded in append-only `StaffAuditEvent` via `audit.record_staff`, never in
  `django_admin_log` (which the restricted `greenlit_app` DB role cannot write or read).
- Tenant-scoped models (`Organisation`, `Job`, `AiCall`, `StoredFile`) never bypass PostgreSQL
  RLS: operators select an org via `?org_id=<uuid>` (validated against `OrgRegistry`), and views
  run inside `org_scope(org_id, request.user.pk)`.
"""

from contextlib import nullcontext
from typing import Any
from urllib.parse import urlencode
from uuid import UUID

from django.conf import settings
from django.contrib import admin, messages
from django.contrib.admin.views.main import ChangeList
from django.http import (
    Http404,
    HttpRequest,
    HttpResponse,
    HttpResponseForbidden,
    HttpResponseRedirect,
)
from django.urls import reverse

from apps.core import audit
from apps.core.mfa import needs_staff_mfa
from apps.core.models import OrgRegistry
from apps.core.tenancy import org_scope


class GreenlitAdminSite(admin.AdminSite):
    site_header = "Greenlit Ops Admin"
    site_title = "Greenlit Admin"
    index_title = "Platform Operations"
    index_template = "greenlit_admin/index.html"

    def login(
        self, request: HttpRequest, extra_context: dict[str, Any] | None = None
    ) -> HttpResponse:
        if settings.ENFORCE_STAFF_MFA:
            if request.method != "GET":
                return HttpResponseForbidden(
                    "Staff sign-in via /admin/login/ is disabled when MFA is enforced. "
                    "Sign in at /sign-in with two-step verification."
                )
            if request.user.is_authenticated:
                # Signed in but not an operator: sending them to /sign-in would bounce straight
                # back here, so the admin stays invisible instead (404, like /api/staff/).
                raise Http404()
            next_url = request.GET.get("next") or "/admin/"
            if not next_url.startswith("/") or next_url.startswith("//"):
                next_url = "/admin/"
            base = settings.FRONTEND_URL.rstrip("/")
            return HttpResponseRedirect(f"{base}/sign-in?{urlencode({'next': next_url})}")
        return super().login(request, extra_context=extra_context)

    def has_permission(self, request: HttpRequest) -> bool:
        user = getattr(request, "user", None)
        return bool(
            user is not None and user.is_active and user.is_staff and not needs_staff_mfa(user)
        )

    def admin_view(self, view, cacheable=False):
        inner = super().admin_view(view, cacheable=cacheable)

        def guarded(request: HttpRequest, *args, **kwargs) -> HttpResponse:
            user = getattr(request, "user", None)
            if (
                user is not None
                and user.is_authenticated
                and user.is_active
                and user.is_staff
                and needs_staff_mfa(user)
            ):
                return HttpResponseForbidden(
                    "Two-step verification (TOTP) is required for staff access. "
                    "Set it up at /two-step/setup."
                )
            return inner(request, *args, **kwargs)

        return guarded


greenlit_admin_site = GreenlitAdminSite(name="greenlit_admin")


class AuditedModelAdmin(admin.ModelAdmin):
    """Base ModelAdmin that writes to `StaffAuditEvent` instead of `django_admin_log`."""

    # Fields never captured in StaffAuditEvent diffs (even if present on a model).
    audit_excluded_fields: tuple[str, ...] = ("password", "reply", "gaps", "storage_key")

    def _safe_snapshot(self, obj: Any, fields: list[str] | tuple[str, ...]) -> dict[str, Any]:
        data: dict[str, Any] = {}
        for field in fields:
            if field in self.audit_excluded_fields:
                continue
            if hasattr(obj, field):
                value = getattr(obj, field)
                # Skip reverse/M2M managers here; record scalar values only.
                if hasattr(value, "all"):
                    continue
                data[field] = value
        return data

    def save_model(self, request: HttpRequest, obj: Any, form: Any, change: bool) -> None:
        changed = [
            f for f in getattr(form, "changed_data", ()) if f not in self.audit_excluded_fields
        ]
        before: dict[str, Any] = {}
        if change and obj.pk:
            existing = self.model._default_manager.filter(pk=obj.pk).first()
            if existing is not None:
                before = self._safe_snapshot(existing, changed)
        super().save_model(request, obj, form, change)
        after = self._safe_snapshot(obj, changed if change else list(form.fields.keys()))
        request._staff_audit_diff = (before, after)  # type: ignore[attr-defined]

    def log_addition(self, request: HttpRequest, obj: Any, message: Any) -> Any:
        _, after = getattr(request, "_staff_audit_diff", ({}, {}))
        return audit.record_staff(
            f"admin.{self.model._meta.model_name}.added",
            self.model._meta.label_lower,
            obj.pk,
            actor=request.user,
            reason="Django admin add",
            target_org_id=getattr(obj, "org_id", None),
            after=after,
        )

    def log_change(self, request: HttpRequest, obj: Any, message: Any) -> Any:
        before, after = getattr(request, "_staff_audit_diff", ({}, {}))
        return audit.record_staff(
            f"admin.{self.model._meta.model_name}.changed",
            self.model._meta.label_lower,
            obj.pk,
            actor=request.user,
            reason="Django admin change",
            target_org_id=getattr(obj, "org_id", None),
            before=before,
            after=after,
        )

    def log_deletion(self, request: HttpRequest, obj: Any, object_repr: str) -> Any:
        return audit.record_staff(
            f"admin.{self.model._meta.model_name}.deleted",
            self.model._meta.label_lower,
            obj.pk,
            actor=request.user,
            reason="Django admin delete",
            target_org_id=getattr(obj, "org_id", None),
        )

    def log_deletions(self, request: HttpRequest, queryset: Any) -> Any:
        # What Django calls for one delete and for "delete selected". Its own version writes to
        # django_admin_log, which the app's database role may not touch.
        return [self.log_deletion(request, obj, "") for obj in queryset]

    def history_view(
        self, request: HttpRequest, object_id: str, extra_context: dict[str, Any] | None = None
    ) -> HttpResponse:
        # Redirect history requests to StaffAuditEvent instead of querying django_admin_log.
        url = reverse("greenlit_admin:core_staffauditevent_changelist")
        return HttpResponseRedirect(f"{url}?{urlencode({'q': object_id})}")


class ScopedChangeList(ChangeList):
    """Allows `?org_id=<uuid>` without triggering Django's filter-validation error."""

    def get_filters_params(self, params: dict[str, Any] | None = None) -> dict[str, Any]:
        filtered = super().get_filters_params(params)
        filtered.pop("org_id", None)
        return filtered

    def url_for_result(self, result: Any) -> str:
        url = super().url_for_result(result)
        org_id = self.params.get("org_id")
        if org_id:
            sep = "&" if "?" in url else "?"
            return f"{url}{sep}{urlencode({'org_id': org_id})}"
        return url


class ScopedTenantAdmin(AuditedModelAdmin):
    """RLS-safe ModelAdmin for tenant-scoped tables.

    Requires `?org_id=<uuid>` (validated against `OrgRegistry`) and executes views inside
    `org_scope(org_id, request.user.pk)` so PostgreSQL forced RLS stays enabled.
    """

    def get_changelist(self, request: HttpRequest, **kwargs):
        return ScopedChangeList

    def _selected_org_id(self, request: HttpRequest, object_id: str | None = None) -> UUID | None:
        raw = request.GET.get("org_id", "").strip()
        if not raw and object_id and self.model._meta.model_name == "organisation":
            raw = object_id
        if not raw:
            return None
        try:
            parsed = UUID(raw)
        except ValueError:
            return None
        if not OrgRegistry.objects.filter(organisation_id=parsed).exists():
            return None
        return parsed

    def get_queryset(self, request: HttpRequest):
        if (
            self._selected_org_id(request) is None
            and getattr(request, "_scoped_org_id", None) is None
        ):
            return self.model.objects.none()
        return super().get_queryset(request)

    def _with_scope(self, request: HttpRequest, object_id: str | None = None):
        selected = self._selected_org_id(request, object_id=object_id)
        request._scoped_org_id = selected  # type: ignore[attr-defined]
        if selected is None:
            return nullcontext()
        return org_scope(selected, getattr(request.user, "pk", None))

    def _render_in_scope(self, response: HttpResponse) -> HttpResponse:
        # Render TemplateResponse while org_scope is still active so admin list filters
        # and form querysets do not evaluate after Middleware/with-block clears app.org_id.
        render = getattr(response, "render", None)
        if callable(render):
            return render()
        return response

    def changelist_view(
        self, request: HttpRequest, extra_context: dict[str, Any] | None = None
    ) -> HttpResponse:
        with self._with_scope(request):
            if getattr(request, "_scoped_org_id", None) is None:
                messages.info(
                    request,
                    "Select an organisation with ?org_id=<uuid> (from Core > Org registries) "
                    "to view tenant records under row-level security.",
                )
            return self._render_in_scope(
                super().changelist_view(request, extra_context=extra_context)
            )

    def change_view(
        self,
        request: HttpRequest,
        object_id: str,
        form_url: str = "",
        extra_context: dict[str, Any] | None = None,
    ) -> HttpResponse:
        with self._with_scope(request, object_id=object_id):
            return self._render_in_scope(
                super().change_view(
                    request, object_id, form_url=form_url, extra_context=extra_context
                )
            )

    def add_view(
        self,
        request: HttpRequest,
        form_url: str = "",
        extra_context: dict[str, Any] | None = None,
    ) -> HttpResponse:
        with self._with_scope(request):
            return self._render_in_scope(
                super().add_view(request, form_url=form_url, extra_context=extra_context)
            )

    def delete_view(
        self,
        request: HttpRequest,
        object_id: str,
        extra_context: dict[str, Any] | None = None,
    ) -> HttpResponse:
        with self._with_scope(request, object_id=object_id):
            return self._render_in_scope(
                super().delete_view(request, object_id, extra_context=extra_context)
            )

    def _preserve_org_redirect(self, request: HttpRequest, response: HttpResponse) -> HttpResponse:
        org_id = getattr(request, "_scoped_org_id", None)
        if org_id and isinstance(response, HttpResponseRedirect) and "org_id=" not in response.url:
            sep = "&" if "?" in response.url else "?"
            return HttpResponseRedirect(f"{response.url}{sep}{urlencode({'org_id': str(org_id)})}")
        return response

    def response_change(self, request: HttpRequest, obj: Any) -> HttpResponse:
        return self._preserve_org_redirect(request, super().response_change(request, obj))

    def response_add(self, request: HttpRequest, obj: Any, post_url_continue=None) -> HttpResponse:
        return self._preserve_org_redirect(
            request, super().response_add(request, obj, post_url_continue=post_url_continue)
        )
