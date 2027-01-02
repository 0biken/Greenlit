import { lazy } from 'react'

// Route-level code-splitting (M9-04): keeps the initial bundle light for Lagos/London loads.
export const InboxPage = lazy(() => import('../features/inbox/InboxPage').then((m) => ({ default: m.InboxPage })))
export const ProjectsList = lazy(() => import('../features/projects/ProjectsList').then((m) => ({ default: m.ProjectsList })))
export const ProjectHome = lazy(() => import('../features/projects/ProjectHome').then((m) => ({ default: m.ProjectHome })))
export const SettingsPage = lazy(() => import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
export const SourcesList = lazy(() => import('../features/sources/SourcesList').then((m) => ({ default: m.SourcesList })))
export const DraftReview = lazy(() => import('../features/sources/DraftReview').then((m) => ({ default: m.DraftReview })))
export const ScreensList = lazy(() => import('../features/screens/ScreensList').then((m) => ({ default: m.ScreensList })))
export const ScreenSetPage = lazy(() => import('../features/screens/ScreenSetPage').then((m) => ({ default: m.ScreenSetPage })))
export const RequirementsList = lazy(() =>
  import('../features/requirements/RequirementsList').then((m) => ({ default: m.RequirementsList })),
)
export const RequirementPage = lazy(() =>
  import('../features/requirements/RequirementPage').then((m) => ({ default: m.RequirementPage })),
)
export const NewRequirementPage = lazy(() =>
  import('../features/requirements/RequirementPage').then((m) => ({ default: m.NewRequirementPage })),
)
export const PlansList = lazy(() => import('../features/plans/PlansList').then((m) => ({ default: m.PlansList })))
export const PlanPage = lazy(() => import('../features/plans/PlanPage').then((m) => ({ default: m.PlanPage })))
export const PlanEditor = lazy(() => import('../features/plans/PlanEditor').then((m) => ({ default: m.PlanEditor })))
export const PlanDiff = lazy(() => import('../features/plans/PlanDiff').then((m) => ({ default: m.PlanDiff })))
export const CaseDrafts = lazy(() => import('../features/plans/CaseDrafts').then((m) => ({ default: m.CaseDrafts })))
export const CasePage = lazy(() => import('../features/plans/CasePage').then((m) => ({ default: m.CasePage })))
export const ReleasesList = lazy(() => import('../features/releases/ReleasesList').then((m) => ({ default: m.ReleasesList })))
export const ReleasePage = lazy(() => import('../features/releases/ReleasePage').then((m) => ({ default: m.ReleasePage })))
export const RunsList = lazy(() => import('../features/runs/RunsList').then((m) => ({ default: m.RunsList })))
export const RunPage = lazy(() => import('../features/runs/RunPage').then((m) => ({ default: m.RunPage })))
export const DefectsList = lazy(() => import('../features/defects/DefectsList').then((m) => ({ default: m.DefectsList })))
export const NewDefectPage = lazy(() => import('../features/defects/NewDefectPage').then((m) => ({ default: m.NewDefectPage })))
export const ReportBugPage = lazy(() => import('../features/defects/ReportBugPage').then((m) => ({ default: m.ReportBugPage })))
export const DefectDetailPage = lazy(() =>
  import('../features/defects/DefectDetailPage').then((m) => ({ default: m.DefectDetailPage })),
)
export const ChangesPage = lazy(() => import('../features/changes/ChangesPage').then((m) => ({ default: m.ChangesPage })))
export const SharedReportPage = lazy(() =>
  import('../features/shared/SharedReportPage').then((m) => ({ default: m.SharedReportPage })),
)
export const BetaPage = lazy(() => import('../features/beta/BetaPage'))
export const PrivacyPage = lazy(() => import('../features/legal/LegalPages').then((m) => ({ default: m.PrivacyPage })))
export const TermsPage = lazy(() => import('../features/legal/LegalPages').then((m) => ({ default: m.TermsPage })))
export const CookiesPage = lazy(() => import('../features/legal/LegalPages').then((m) => ({ default: m.CookiesPage })))
export const SecurityPage = lazy(() => import('../features/legal/LegalPages').then((m) => ({ default: m.SecurityPage })))
export const StaffOverviewPage = lazy(() =>
  import('../features/staff/StaffOverviewPage').then((m) => ({ default: m.StaffOverviewPage })),
)
export const StaffOrgsPage = lazy(() =>
  import('../features/staff/StaffOrgsPage').then((m) => ({ default: m.StaffOrgsPage })),
)
export const StaffBetaPage = lazy(() =>
  import('../features/staff/StaffBetaPage').then((m) => ({ default: m.StaffBetaPage })),
)
export const StaffAiPage = lazy(() =>
  import('../features/staff/StaffAiPage').then((m) => ({ default: m.StaffAiPage })),
)
export const StaffFlagsPage = lazy(() =>
  import('../features/staff/StaffFlagsPage').then((m) => ({ default: m.StaffFlagsPage })),
)
export const StaffJobsPage = lazy(() =>
  import('../features/staff/StaffJobsPage').then((m) => ({ default: m.StaffJobsPage })),
)
export const StaffUsersPage = lazy(() =>
  import('../features/staff/StaffUsersPage').then((m) => ({ default: m.StaffUsersPage })),
)
export const StaffAuditPage = lazy(() =>
  import('../features/staff/StaffAuditPage').then((m) => ({ default: m.StaffAuditPage })),
)
