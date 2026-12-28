from django.conf import settings
from django.urls import include, path

from apps.ai import views as ai_views
from apps.changes import views as change_views
from apps.core import views_export, views_jobs, views_orgs, views_search, views_trash
from apps.core.admin_site import greenlit_admin_site
from apps.core.views import (
    PublicSchemaView,
    csrf,
    current_organisation,
    end_all_sessions,
    flags,
    health,
    me,
)
from apps.defects import views as defect_views
from apps.files import views as file_views
from apps.files import views_identity
from apps.inbox import views as inbox_views
from apps.plans import views as plan_views
from apps.reports import views as report_views
from apps.requirements import views as requirement_views
from apps.runs import views as run_views
from apps.screens import views as screen_views
from apps.sources import views as source_views
from apps.staff import beta as beta_views
from apps.staff import views as staff_views

urlpatterns = [
    path("admin/", greenlit_admin_site.urls),
    # Sign-in for the single-page app (decision 012). `accounts/` stays only for the
    # social provider callbacks; allauth's own pages are switched off (HEADLESS_ONLY).
    path("_allauth/", include("allauth.headless.urls")),
    path("accounts/", include("allauth.urls")),
    path("api/health/", health, name="health"),
    path("api/csrf/", csrf, name="csrf"),
    path("api/flags/", flags, name="flags"),
    path("api/beta/applications/", beta_views.apply, name="beta-apply"),
    path("api/me/", me, name="me"),
    path("api/me/export/", views_export.export_me, name="me-export"),
    path("api/me/delete/", views_export.delete_me, name="me-delete"),
    path("api/sessions/end-all/", end_all_sessions, name="end-all-sessions"),
    path("api/org/", current_organisation, name="current-organisation"),
    path("api/org/logo/", views_identity.org_logo, name="org-logo"),
    path("api/org/my-photo/", views_identity.my_photo, name="org-my-photo"),
    path("api/org/export/", views_export.export_organisation, name="org-export"),
    path("api/trash/", views_trash.trash_list, name="trash-list"),
    path("api/trash/restore/", views_trash.trash_restore, name="trash-restore"),
    path("api/search/", views_search.search, name="search"),
    path("api/ai/usage/", ai_views.ai_usage, name="ai-usage"),
    path("api/orgs/", views_orgs.create_organisation, name="create-organisation"),
    path("api/invites/", views_orgs.invite, name="invite"),
    path("api/invites/accept/", views_orgs.accept_invite, name="accept-invite"),
    path("api/invites/<uuid:invite_id>/", views_orgs.invite_detail, name="invite-detail"),
    path("api/members/", views_orgs.members, name="members"),
    path("api/members/<uuid:user_id>/", views_orgs.member_detail, name="member-detail"),
    path("api/projects/", views_orgs.projects, name="projects"),
    path("api/projects/<str:key>/", views_orgs.project_detail, name="project-detail"),
    path("api/projects/<str:key>/members/", views_orgs.project_members, name="project-members"),
    path(
        "api/projects/<str:key>/members/<uuid:user_id>/",
        views_orgs.project_member_detail,
        name="project-member-detail",
    ),
    path("api/jobs/", views_jobs.job_list, name="jobs"),
    path("api/jobs/<uuid:job_id>/", views_jobs.job_detail, name="job-detail"),
    path("api/jobs/<uuid:job_id>/rerun/", views_jobs.job_rerun, name="job-rerun"),
    path("api/projects/<str:key>/files/", file_views.start_upload, name="file-upload"),
    path("api/files/<uuid:file_id>/", file_views.file_detail, name="file-detail"),
    path("api/files/<uuid:file_id>/complete/", file_views.complete_upload, name="file-complete"),
    path("api/files/<uuid:file_id>/download/", file_views.download, name="file-download"),
    # Development stand-ins for the storage bucket; answer 404 unless storage is "local".
    path("files/local/upload/<str:token>/", file_views.local_upload, name="file-local-upload"),
    path(
        "files/local/download/<str:token>/", file_views.local_download, name="file-local-download"
    ),
    path("api/inbox/", inbox_views.inbox, name="inbox"),
    path("api/inbox/<str:item_id>/snooze/", inbox_views.snooze, name="inbox-snooze"),
    path("api/inbox/<str:item_id>/unsnooze/", inbox_views.unsnooze, name="inbox-unsnooze"),
    path("api/projects/<str:key>/summary/", report_views.summary, name="project-summary"),
    path("api/projects/<str:key>/metrics/", report_views.metrics, name="project-metrics"),
    path("api/projects/<str:key>/changes/", change_views.changes, name="changes"),
    path(
        "api/projects/<str:key>/changes/<uuid:change_id>/",
        change_views.change_detail,
        name="change-detail",
    ),
    path(
        "api/projects/<str:key>/changes/<uuid:change_id>/replan/",
        change_views.replan,
        name="change-replan",
    ),
    path(
        "api/projects/<str:key>/changes/<uuid:change_id>/tasks/",
        change_views.tasks,
        name="change-tasks",
    ),
    path(
        "api/projects/<str:key>/changes/<uuid:change_id>/tasks/<uuid:task_id>/review/",
        change_views.task_review,
        name="change-task-review",
    ),
    path(
        "api/projects/<str:key>/changes/<uuid:change_id>/tasks/<uuid:task_id>/assign/",
        change_views.assign,
        name="change-task-assign",
    ),
    path(
        "api/projects/<str:key>/changes/<uuid:change_id>/tasks/<uuid:task_id>/done/",
        change_views.task_done,
        name="change-task-done",
    ),
    path(
        "api/projects/<str:key>/changes/<uuid:change_id>/decision/",
        change_views.decide,
        name="change-decision",
    ),
    path(
        "api/projects/<str:key>/requirements/", requirement_views.requirements, name="requirements"
    ),
    path(
        "api/projects/<str:key>/requirements/<str:requirement_id>/",
        requirement_views.requirement_detail,
        name="requirement-detail",
    ),
    path(
        "api/projects/<str:key>/requirements/<str:requirement_id>/review/",
        source_views.review,
        name="requirement-review",
    ),
    path("api/projects/<str:key>/sources/", source_views.sources, name="sources"),
    path("api/projects/<str:key>/screens/", screen_views.screen_sets, name="screen-sets"),
    path(
        "api/projects/<str:key>/screens/<uuid:set_id>/",
        screen_views.screen_set,
        name="screen-set",
    ),
    path(
        "api/projects/<str:key>/screens/<uuid:set_id>/read/",
        screen_views.read_again,
        name="screen-set-read",
    ),
    path(
        "api/projects/<str:key>/screens/<uuid:set_id>/to-plan/",
        screen_views.to_plan,
        name="screen-set-to-plan",
    ),
    path(
        "api/projects/<str:key>/screens/<uuid:set_id>/screens/<uuid:screen_id>/",
        screen_views.screen,
        name="screen",
    ),
    path(
        "api/projects/<str:key>/screens/<uuid:set_id>/ideas/<uuid:idea_id>/",
        screen_views.idea,
        name="screen-idea",
    ),
    path(
        "api/projects/<str:key>/sources/<uuid:source_id>/",
        source_views.source_detail,
        name="source-detail",
    ),
    path(
        "api/projects/<str:key>/sources/<uuid:source_id>/draft/",
        source_views.draft,
        name="source-draft",
    ),
    path(
        "api/projects/<str:key>/sources/<uuid:source_id>/accept/",
        source_views.accept,
        name="source-accept",
    ),
    path("api/projects/<str:key>/plans/", plan_views.plans, name="plans"),
    path("api/projects/<str:key>/plans/<str:plan_id>/", plan_views.plan_detail, name="plan-detail"),
    path("api/projects/<str:key>/plans/<str:plan_id>/draft/", plan_views.draft, name="plan-draft"),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/draft/cases/",
        plan_views.draft_cases,
        name="plan-draft-cases",
    ),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/draft/cases/<str:case_id>/",
        plan_views.draft_case,
        name="plan-draft-case",
    ),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/draft/submit/",
        plan_views.submit,
        name="plan-submit",
    ),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/draft/approve/",
        plan_views.approve,
        name="plan-approve",
    ),
    path("api/projects/<str:key>/plans/<str:plan_id>/diff/", plan_views.diff, name="plan-diff"),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/case-drafts/",
        plan_views.case_drafts,
        name="plan-case-drafts",
    ),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/case-drafts/accept/",
        plan_views.case_drafts_accept,
        name="plan-case-drafts-accept",
    ),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/case-drafts/<str:case_id>/",
        plan_views.case_draft,
        name="plan-case-draft",
    ),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/case-drafts/<str:case_id>/review/",
        plan_views.case_draft_review,
        name="plan-case-draft-review",
    ),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/versions/<str:version>/",
        plan_views.version_detail,
        name="plan-version",
    ),
    path(
        "api/projects/<str:key>/plans/<str:plan_id>/versions/<str:version>/roll-back/",
        plan_views.roll_back,
        name="plan-roll-back",
    ),
    path("api/projects/<str:key>/cases/<str:case_id>/", plan_views.case_detail, name="case-detail"),
    path("api/projects/<str:key>/releases/", run_views.releases, name="releases"),
    path(
        "api/projects/<str:key>/releases/<str:version>/cancel/",
        run_views.cancel_release,
        name="release-cancel",
    ),
    path("api/projects/<str:key>/runs/", run_views.runs, name="runs"),
    path("api/projects/<str:key>/runs/<str:run_id>/", run_views.run_detail, name="run-detail"),
    path(
        "api/projects/<str:key>/runs/<str:run_id>/complete/",
        run_views.complete,
        name="run-complete",
    ),
    path(
        "api/projects/<str:key>/runs/<str:run_id>/results/<uuid:result_id>/",
        run_views.result,
        name="run-result",
    ),
    path(
        "api/projects/<str:key>/runs/<str:run_id>/results/<uuid:result_id>/evidence/",
        run_views.result_evidence,
        name="run-result-evidence",
    ),
    path(
        "api/projects/<str:key>/releases/<str:version>/",
        report_views.release_detail,
        name="release-detail",
    ),
    path(
        "api/projects/<str:key>/releases/<str:version>/report.pdf",
        report_views.report_pdf,
        name="release-report-pdf",
    ),
    path(
        "api/projects/<str:key>/releases/<str:version>/share-links/",
        report_views.share_links,
        name="release-share-links",
    ),
    path(
        "api/projects/<str:key>/releases/<str:version>/share-links/<uuid:link_id>/",
        report_views.share_link_detail,
        name="release-share-link",
    ),
    path("api/shared/<str:token>/", report_views.shared_report, name="shared-report"),
    path("api/shared/<str:token>/report.pdf", report_views.shared_report_pdf, name="shared-pdf"),
    path(
        "api/projects/<str:key>/releases/<str:version>/sign-off/",
        report_views.sign_off,
        name="release-sign-off",
    ),
    path(
        "api/projects/<str:key>/releases/<str:version>/report/draft/",
        report_views.draft_report,
        name="release-report-draft",
    ),
    path(
        "api/projects/<str:key>/releases/<str:version>/report/",
        report_views.report,
        name="release-report",
    ),
    path(
        "api/projects/<str:key>/recommendations/",
        report_views.recommendations,
        name="recommendations",
    ),
    path("api/projects/<str:key>/defects/", defect_views.defects, name="defects"),
    path(
        "api/projects/<str:key>/sources/<uuid:source_id>/import-report/",
        source_views.import_report,
        name="source-import-report",
    ),
    # Before the detail route, which would otherwise read "report" as a defect ID.
    path("api/projects/<str:key>/defects/report/", defect_views.report, name="defect-report"),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/",
        defect_views.defect_detail,
        name="defect-detail",
    ),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/status/",
        defect_views.set_status,
        name="defect-status",
    ),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/decision/",
        defect_views.decision,
        name="defect-decision",
    ),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/fixed/",
        defect_views.mark_fixed,
        name="defect-fixed",
    ),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/assign/",
        defect_views.assign,
        name="defect-assign",
    ),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/retests/",
        defect_views.retests,
        name="defect-retests",
    ),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/triage/",
        defect_views.triage,
        name="defect-triage",
    ),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/dismiss/",
        defect_views.dismiss,
        name="defect-dismiss",
    ),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/merge/",
        defect_views.merge_imported,
        name="defect-import-merge",
    ),
    path(
        "api/projects/<str:key>/defects/<str:defect_id>/write-up/",
        defect_views.write_up,
        name="defect-write-up",
    ),
    path("api/schema/", PublicSchemaView.as_view(), name="schema"),
    path("api/staff/overview/", staff_views.overview, name="staff-overview"),
    path("api/staff/orgs/", staff_views.orgs, name="staff-orgs"),
    path("api/staff/orgs/<uuid:org_id>/", staff_views.org_detail, name="staff-org-detail"),
    path(
        "api/staff/orgs/<uuid:org_id>/owner-invite/",
        staff_views.org_owner_invite,
        name="staff-org-owner-invite",
    ),
    path(
        "api/staff/orgs/<uuid:org_id>/ai-controls/",
        staff_views.org_ai_controls,
        name="staff-org-ai-controls",
    ),
    path("api/staff/orgs/<uuid:org_id>/flags/", staff_views.org_flags, name="staff-org-flags"),
    path(
        "api/staff/orgs/<uuid:org_id>/soft-delete/",
        staff_views.org_soft_delete,
        name="staff-org-soft-delete",
    ),
    path(
        "api/staff/orgs/<uuid:org_id>/restore/",
        staff_views.org_restore,
        name="staff-org-restore",
    ),
    path(
        "api/staff/orgs/<uuid:org_id>/ai-credits/",
        staff_views.org_grant_ai_credits,
        name="staff-org-ai-credits",
    ),
    path(
        "api/staff/orgs/<uuid:org_id>/notify-export/",
        staff_views.org_notify_export,
        name="staff-org-notify-export",
    ),
    path(
        "api/staff/beta-applications/",
        staff_views.beta_applications,
        name="staff-beta-applications",
    ),
    path(
        "api/staff/beta-applications/<uuid:application_id>/accept/",
        staff_views.beta_application_accept,
        name="staff-beta-application-accept",
    ),
    path(
        "api/staff/beta-applications/<uuid:application_id>/decline/",
        staff_views.beta_application_decline,
        name="staff-beta-application-decline",
    ),
    path(
        "api/staff/beta-applications/<uuid:application_id>/reopen/",
        staff_views.beta_application_reopen,
        name="staff-beta-application-reopen",
    ),
    path(
        "api/staff/beta-applications/<uuid:application_id>/resend-invite/",
        staff_views.beta_application_resend_invite,
        name="staff-beta-application-resend-invite",
    ),
    path("api/staff/jobs/", staff_views.jobs_list, name="staff-jobs"),
    path("api/staff/jobs/<uuid:job_id>/rerun/", staff_views.job_rerun, name="staff-job-rerun"),
    path("api/staff/users/", staff_views.users_list, name="staff-users"),
    path("api/staff/users/<uuid:user_id>/", staff_views.user_detail, name="staff-user-detail"),
    path(
        "api/staff/users/<uuid:user_id>/end-sessions/",
        staff_views.user_end_sessions,
        name="staff-user-end-sessions",
    ),
    path(
        "api/staff/users/<uuid:user_id>/clear-bounce/",
        staff_views.user_clear_bounce,
        name="staff-user-clear-bounce",
    ),
    path("api/staff/audit/", staff_views.audit_log, name="staff-audit"),
    path("api/staff/audit/export/", staff_views.audit_export_csv, name="staff-audit-export"),
    path("api/staff/compliance/", staff_views.compliance_summary, name="staff-compliance"),
    path(
        "api/staff/ops/backup-drill/",
        staff_views.ops_backup_drill,
        name="staff-ops-backup-drill",
    ),
    path("api/staff/access-review/", staff_views.access_review, name="staff-access-review"),
    path(
        "api/staff/access-review/export/",
        staff_views.access_review_export_csv,
        name="staff-access-review-export",
    ),
]

if getattr(settings, "BREVO_WEBHOOK_SECRET", ""):
    # A missing secret disables the public webhook route rather than accepting unsigned events.
    urlpatterns.append(path("anymail/", include("anymail.urls")))
