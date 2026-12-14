import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate, useRouteError } from 'react-router'
import { ErrorState, SkeletonRows } from '../design/states'
import { EnrolTotp, RequestReset, ResetPassword, SignIn, SignUp, TwoStep, VerifyEmail } from '../features/auth/AuthPages'
import { AcceptInvite, Welcome } from '../features/orgs/OrgPages'
import { NotFound } from '../features/NotFound'
import { AppShell } from './AppShell'
import { Gate, SignedInOnly } from './Gate'
import { StaffGate } from '../features/staff/StaffGate'
import { StaffShell } from '../features/staff/StaffShell'

// Route-level code-splitting (M9-04): keeps the initial bundle light for Lagos/London loads.
const InboxPage = lazy(() => import('../features/inbox/InboxPage').then((m) => ({ default: m.InboxPage })))
const ProjectsList = lazy(() => import('../features/projects/ProjectsList').then((m) => ({ default: m.ProjectsList })))
const ProjectHome = lazy(() => import('../features/projects/ProjectHome').then((m) => ({ default: m.ProjectHome })))
const SettingsPage = lazy(() => import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const SourcesList = lazy(() => import('../features/sources/SourcesList').then((m) => ({ default: m.SourcesList })))
const DraftReview = lazy(() => import('../features/sources/DraftReview').then((m) => ({ default: m.DraftReview })))
const ScreensList = lazy(() => import('../features/screens/ScreensList').then((m) => ({ default: m.ScreensList })))
const ScreenSetPage = lazy(() => import('../features/screens/ScreenSetPage').then((m) => ({ default: m.ScreenSetPage })))
const RequirementsList = lazy(() =>
  import('../features/requirements/RequirementsList').then((m) => ({ default: m.RequirementsList })),
)
const RequirementPage = lazy(() =>
  import('../features/requirements/RequirementPage').then((m) => ({ default: m.RequirementPage })),
)
const NewRequirementPage = lazy(() =>
  import('../features/requirements/RequirementPage').then((m) => ({ default: m.NewRequirementPage })),
)
const PlansList = lazy(() => import('../features/plans/PlansList').then((m) => ({ default: m.PlansList })))
const PlanPage = lazy(() => import('../features/plans/PlanPage').then((m) => ({ default: m.PlanPage })))
const PlanEditor = lazy(() => import('../features/plans/PlanEditor').then((m) => ({ default: m.PlanEditor })))
const PlanDiff = lazy(() => import('../features/plans/PlanDiff').then((m) => ({ default: m.PlanDiff })))
const CaseDrafts = lazy(() => import('../features/plans/CaseDrafts').then((m) => ({ default: m.CaseDrafts })))
const CasePage = lazy(() => import('../features/plans/CasePage').then((m) => ({ default: m.CasePage })))
const ReleasesList = lazy(() => import('../features/releases/ReleasesList').then((m) => ({ default: m.ReleasesList })))
const ReleasePage = lazy(() => import('../features/releases/ReleasePage').then((m) => ({ default: m.ReleasePage })))
const RunsList = lazy(() => import('../features/runs/RunsList').then((m) => ({ default: m.RunsList })))
const RunPage = lazy(() => import('../features/runs/RunPage').then((m) => ({ default: m.RunPage })))
const DefectsList = lazy(() => import('../features/defects/DefectsList').then((m) => ({ default: m.DefectsList })))
const NewDefectPage = lazy(() => import('../features/defects/NewDefectPage').then((m) => ({ default: m.NewDefectPage })))
const ReportBugPage = lazy(() => import('../features/defects/ReportBugPage').then((m) => ({ default: m.ReportBugPage })))
const DefectDetailPage = lazy(() =>
  import('../features/defects/DefectDetailPage').then((m) => ({ default: m.DefectDetailPage })),
)
const ChangesPage = lazy(() => import('../features/changes/ChangesPage').then((m) => ({ default: m.ChangesPage })))
const SharedReportPage = lazy(() =>
  import('../features/shared/SharedReportPage').then((m) => ({ default: m.SharedReportPage })),
)
const SecurityPage = lazy(() =>
  import('../features/public/SecurityPage').then((m) => ({ default: m.SecurityPage })),
)
const StaffOverviewPage = lazy(() =>
  import('../features/staff/StaffOverviewPage').then((m) => ({ default: m.StaffOverviewPage })),
)
const StaffOrgsPage = lazy(() =>
  import('../features/staff/StaffOrgsPage').then((m) => ({ default: m.StaffOrgsPage })),
)
const StaffAiPage = lazy(() =>
  import('../features/staff/StaffAiPage').then((m) => ({ default: m.StaffAiPage })),
)
const StaffFlagsPage = lazy(() =>
  import('../features/staff/StaffFlagsPage').then((m) => ({ default: m.StaffFlagsPage })),
)
const StaffJobsPage = lazy(() =>
  import('../features/staff/StaffJobsPage').then((m) => ({ default: m.StaffJobsPage })),
)
const StaffUsersPage = lazy(() =>
  import('../features/staff/StaffUsersPage').then((m) => ({ default: m.StaffUsersPage })),
)
const StaffAuditPage = lazy(() =>
  import('../features/staff/StaffAuditPage').then((m) => ({ default: m.StaffAuditPage })),
)

function RouteError() {
  const error = useRouteError()
  console.error(error)
  return (
    <ErrorState
      message="Something went wrong on this screen. Reload the page to try again."
      retryLabel="Reload the page"
      onRetry={() => window.location.reload()}
    />
  )
}

function page(node: ReactNode) {
  return <Suspense fallback={<SkeletonRows rows={5} />}>{node}</Suspense>
}

// URLs use display IDs and project keys: /hube, /hube/releases/2.4.1 (DATA §4).
export const router = createBrowserRouter([
  // A share link: no sign-in, the token in the address is the credential.
  { path: '/shared/:token', element: page(<SharedReportPage />) },
  { path: '/security', element: page(<SecurityPage />) },
  { path: '/sign-in', element: <SignIn /> },
  { path: '/sign-up', element: <SignUp /> },
  { path: '/two-step', element: <TwoStep /> },
  { path: '/verify-email/:key', element: <VerifyEmail /> },
  { path: '/reset-password', element: <RequestReset /> },
  { path: '/reset-password/:key', element: <ResetPassword /> },
  { path: '/two-step/setup', element: <SignedInOnly><EnrolTotp /></SignedInOnly> },
  { path: '/welcome', element: <SignedInOnly><Welcome /></SignedInOnly> },
  { path: '/invite/:token', element: <SignedInOnly><AcceptInvite /></SignedInOnly> },
  {
    path: '/staff',
    element: (
      <StaffGate>
        <StaffShell />
      </StaffGate>
    ),
    errorElement: <RouteError />,
    children: [
      { index: true, element: page(<StaffOverviewPage />) },
      { path: 'orgs', element: page(<StaffOrgsPage />) },
      { path: 'ai', element: page(<StaffAiPage />) },
      { path: 'flags', element: page(<StaffFlagsPage />) },
      { path: 'jobs', element: page(<StaffJobsPage />) },
      { path: 'users', element: page(<StaffUsersPage />) },
      { path: 'audit', element: page(<StaffAuditPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
  {
    element: (
      <Gate>
        <AppShell />
      </Gate>
    ),
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Navigate to="/inbox" replace /> },
      { path: 'inbox', element: page(<InboxPage />) },
      { path: 'projects', element: page(<ProjectsList />) },
      { path: 'settings', element: page(<SettingsPage />) },
      { path: 'settings/:section', element: page(<SettingsPage />) },
      { path: ':projectKey', element: page(<ProjectHome />) },
      { path: ':projectKey/sources', element: page(<SourcesList />) },
      { path: ':projectKey/sources/:id', element: page(<DraftReview />) },
      { path: ':projectKey/screens', element: page(<ScreensList />) },
      { path: ':projectKey/screens/:id', element: page(<ScreenSetPage />) },
      { path: ':projectKey/requirements', element: page(<RequirementsList />) },
      { path: ':projectKey/requirements/new', element: page(<NewRequirementPage />) },
      { path: ':projectKey/requirements/:no', element: page(<RequirementPage />) },
      { path: ':projectKey/plans', element: page(<PlansList />) },
      { path: ':projectKey/plans/:no', element: page(<PlanPage />) },
      { path: ':projectKey/plans/:no/edit', element: page(<PlanEditor />) },
      { path: ':projectKey/plans/:no/diff', element: page(<PlanDiff />) },
      { path: ':projectKey/plans/:no/drafts', element: page(<CaseDrafts />) },
      { path: ':projectKey/cases/:no', element: page(<CasePage />) },
      { path: ':projectKey/releases', element: page(<ReleasesList />) },
      { path: ':projectKey/releases/:version', element: page(<ReleasePage />) },
      { path: ':projectKey/runs', element: page(<RunsList />) },
      { path: ':projectKey/runs/:no', element: page(<RunPage />) },
      { path: ':projectKey/bugs', element: page(<DefectsList />) },
      { path: ':projectKey/bugs/new', element: page(<NewDefectPage />) },
      { path: ':projectKey/bugs/report', element: page(<ReportBugPage />) },
      { path: ':projectKey/bugs/:no', element: page(<DefectDetailPage />) },
      { path: ':projectKey/changes', element: page(<ChangesPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
])
