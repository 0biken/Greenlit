"""DRF serializers for the internal Admin Portal (`/api/staff/*`).

Every serializer uses explicit, metadata-only allow-lists so customer document text,
defect descriptions, AI prompt/reply payloads, and file download URLs are never exposed.
"""

from rest_framework import serializers

from apps.staff.models import BetaStatus, BetaTeamType


def _validate_reason(value: str) -> str:
    cleaned = value.strip()
    if len(cleaned) < 10:
        raise serializers.ValidationError(
            "Provide an operational reason of at least 10 characters."
        )
    return cleaned


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500)

    def validate_reason(self, value: str) -> str:
        return _validate_reason(value)


class StaffOrgAlertSerializer(serializers.Serializer):
    org_id = serializers.UUIDField()
    slug = serializers.CharField()
    name = serializers.CharField()
    used_credits = serializers.IntegerField()
    allowance = serializers.IntegerField()
    pct_used = serializers.IntegerField()


class StaffOperationalAlertSerializer(serializers.Serializer):
    code = serializers.CharField()
    severity = serializers.ChoiceField(choices=["info", "warn", "critical"])
    title = serializers.CharField()
    count = serializers.IntegerField()
    detail = serializers.CharField()


class StaffOverviewSerializer(serializers.Serializer):
    active_orgs = serializers.IntegerField()
    suspended_orgs = serializers.IntegerField()
    deleted_orgs = serializers.IntegerField()
    total_users = serializers.IntegerField()
    blocked_email_users = serializers.IntegerField()
    dead_jobs = serializers.IntegerField()
    failed_jobs = serializers.IntegerField()
    mtd_ai_cost_usd = serializers.DecimalField(max_digits=12, decimal_places=6)
    mtd_ai_calls = serializers.IntegerField()
    last_rollup_at = serializers.DateTimeField(allow_null=True)
    rollup_stale = serializers.BooleanField()
    last_purge_at = serializers.DateTimeField(allow_null=True)
    last_backup_restore_at = serializers.DateTimeField(allow_null=True)
    waiting_beta_applications = serializers.IntegerField()
    staff_actions_24h = serializers.IntegerField()
    cross_org_404_probes_24h = serializers.IntegerField()
    login_lockouts_24h = serializers.IntegerField()
    rls_errors_24h = serializers.IntegerField()
    ai_cap_alerts = StaffOrgAlertSerializer(many=True)
    operational_alerts = StaffOperationalAlertSerializer(many=True)


class StaffOrgSummarySerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    slug = serializers.CharField()
    plan_tier = serializers.CharField()
    ai_allowance = serializers.IntegerField()
    ai_enabled = serializers.BooleanField()
    storage_limit_bytes = serializers.IntegerField(allow_null=True)
    effective_storage_limit_bytes = serializers.IntegerField()
    is_comped = serializers.BooleanField()
    suspended_at = serializers.DateTimeField(allow_null=True)
    deleted_at = serializers.DateTimeField(allow_null=True)
    days_until_purge = serializers.IntegerField(allow_null=True)
    created_at = serializers.DateTimeField()
    member_count = serializers.IntegerField()
    project_count = serializers.IntegerField()
    mtd_cost_usd = serializers.DecimalField(max_digits=12, decimal_places=6)
    mtd_tokens_in = serializers.IntegerField()
    mtd_tokens_out = serializers.IntegerField()
    mtd_calls = serializers.IntegerField()
    mtd_failed_calls = serializers.IntegerField()
    storage_bytes = serializers.IntegerField()


class StaffBetaAcceptSerializer(ReasonSerializer):
    """The new organisation. No email: the invitation goes to the address that applied."""

    name = serializers.CharField(max_length=200)
    slug = serializers.SlugField(max_length=60, required=False, allow_blank=True)
    plan_tier = serializers.CharField(max_length=30, default="design_partner")
    ai_allowance = serializers.IntegerField(min_value=0, default=2000)
    enabled_flags = serializers.ListField(
        child=serializers.CharField(), required=False, default=list
    )


class StaffOrgCreateSerializer(StaffBetaAcceptSerializer):
    owner_email = serializers.EmailField()


class StaffBetaOrganisationSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    slug = serializers.CharField()
    owner_joined = serializers.BooleanField()
    deleted = serializers.BooleanField()


class StaffBetaApplicationSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    email = serializers.EmailField()
    company = serializers.CharField()
    team_type = serializers.ChoiceField(choices=BetaTeamType.choices)
    note = serializers.CharField(allow_blank=True)
    status = serializers.ChoiceField(choices=BetaStatus.choices)
    created_at = serializers.DateTimeField()
    decided_at = serializers.DateTimeField(allow_null=True)
    decided_by_email = serializers.EmailField(allow_null=True)
    organisation = StaffBetaOrganisationSerializer(allow_null=True)


class StaffBetaCountsSerializer(serializers.Serializer):
    waiting = serializers.IntegerField()
    accepted = serializers.IntegerField()
    declined = serializers.IntegerField()


class StaffBetaApplicationListSerializer(serializers.Serializer):
    counts = StaffBetaCountsSerializer()
    results = StaffBetaApplicationSerializer(many=True)


class StaffOrgUpdateSerializer(ReasonSerializer):
    plan_tier = serializers.CharField(max_length=30, required=False)
    ai_allowance = serializers.IntegerField(min_value=0, required=False)
    storage_limit_bytes = serializers.IntegerField(min_value=0, required=False, allow_null=True)
    is_comped = serializers.BooleanField(required=False)
    suspended = serializers.BooleanField(required=False)
    confirm_slug = serializers.CharField(max_length=100, required=False, allow_blank=True)


class StaffOwnerInviteSerializer(ReasonSerializer):
    email = serializers.EmailField()


class StaffAiFeatureUsageSerializer(serializers.Serializer):
    feature = serializers.CharField()
    calls = serializers.IntegerField()
    failed = serializers.IntegerField()
    tokens_in = serializers.IntegerField()
    tokens_out = serializers.IntegerField()
    cost_usd = serializers.DecimalField(max_digits=12, decimal_places=6)


class StaffAiControlsSerializer(serializers.Serializer):
    org_id = serializers.UUIDField()
    slug = serializers.CharField()
    name = serializers.CharField()
    ai_enabled = serializers.BooleanField()
    ai_allowance = serializers.IntegerField()
    used_credits = serializers.IntegerField()
    mtd_cost_usd = serializers.DecimalField(max_digits=12, decimal_places=6)
    by_feature = StaffAiFeatureUsageSerializer(many=True)


class StaffAiControlsUpdateSerializer(ReasonSerializer):
    ai_enabled = serializers.BooleanField(required=False)
    ai_allowance = serializers.IntegerField(min_value=0, required=False)


class StaffOrgFlagsSerializer(serializers.Serializer):
    org_id = serializers.UUIDField()
    slug = serializers.CharField()
    deployment_defaults = serializers.ListField(child=serializers.CharField())
    overrides = serializers.DictField(child=serializers.BooleanField())
    effective = serializers.ListField(child=serializers.CharField())


class StaffOrgFlagsUpdateSerializer(ReasonSerializer):
    overrides = serializers.DictField(child=serializers.BooleanField(allow_null=True))


class StaffJobSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    org_id = serializers.UUIDField()
    org_slug = serializers.CharField()
    org_name = serializers.CharField()
    kind = serializers.CharField()
    state = serializers.CharField()
    error = serializers.CharField(allow_blank=True)
    attempts = serializers.IntegerField()
    created_at = serializers.DateTimeField()
    started_at = serializers.DateTimeField(allow_null=True)
    finished_at = serializers.DateTimeField(allow_null=True)


class StaffJobRerunSerializer(ReasonSerializer):
    org_id = serializers.UUIDField()


class StaffUserMembershipSerializer(serializers.Serializer):
    org_id = serializers.UUIDField()
    org_slug = serializers.CharField()
    org_name = serializers.CharField()
    role = serializers.CharField()
    status = serializers.CharField()


class StaffUserSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    email = serializers.EmailField()
    name = serializers.CharField(allow_blank=True)
    auth_provider = serializers.CharField()
    is_active = serializers.BooleanField()
    is_staff = serializers.BooleanField()
    is_superuser = serializers.BooleanField()
    mfa_enabled = serializers.BooleanField()
    email_delivery_blocked_address = serializers.EmailField(allow_blank=True)
    email_delivery_issue = serializers.CharField(allow_blank=True)
    email_delivery_issue_at = serializers.DateTimeField(allow_null=True)
    created_at = serializers.DateTimeField()
    memberships = StaffUserMembershipSerializer(many=True)


class StaffUserUpdateSerializer(ReasonSerializer):
    is_active = serializers.BooleanField()


class StaffAuditEventSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    actor_email = serializers.EmailField(allow_null=True)
    action = serializers.CharField()
    target_type = serializers.CharField()
    target_id = serializers.CharField()
    target_org_id = serializers.UUIDField(allow_null=True)
    reason = serializers.CharField(allow_blank=True)
    before = serializers.JSONField()
    after = serializers.JSONField()
    at = serializers.DateTimeField()


class StaffOrgLifecycleConfirmSerializer(ReasonSerializer):
    confirm_slug = serializers.CharField(max_length=60)


class StaffAiCreditGrantSerializer(ReasonSerializer):
    grant_credits = serializers.IntegerField(min_value=1, max_value=1_000_000)


class StaffExportNotifiedSerializer(serializers.Serializer):
    org_id = serializers.UUIDField()
    notified_owners = serializers.IntegerField()


class StaffAccessReviewRowSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    email = serializers.EmailField()
    name = serializers.CharField(allow_blank=True)
    is_active = serializers.BooleanField()
    is_superuser = serializers.BooleanField()
    staff_roles = serializers.ListField(child=serializers.CharField())
    mfa_enabled = serializers.BooleanField()
    last_login = serializers.DateTimeField(allow_null=True)
    actions_90d = serializers.IntegerField()


class StaffOrgExportEventSerializer(serializers.Serializer):
    org_id = serializers.UUIDField()
    org_slug = serializers.CharField()
    org_name = serializers.CharField()
    exported_at = serializers.DateTimeField()


class StaffComplianceSummarySerializer(serializers.Serializer):
    soft_deleted_orgs = StaffOrgSummarySerializer(many=True)
    inactive_users = serializers.IntegerField()
    deleted_accounts = serializers.IntegerField()
    org_exports_30d = serializers.IntegerField()
    recent_org_exports = StaffOrgExportEventSerializer(many=True)
    recent_compliance_events = StaffAuditEventSerializer(many=True)
