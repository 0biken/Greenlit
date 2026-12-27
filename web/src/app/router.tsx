import { Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate, useRouteError } from 'react-router'
import { ErrorState, SkeletonRows } from '../design/states'
import { EnrolTotp, RequestReset, ResetPassword, SignIn, SignUp, TwoStep, VerifyEmail } from '../features/auth/AuthPages'
import { AcceptInvite } from '../features/orgs/AcceptInvite'
import { SetupProject } from '../features/orgs/SetupProject'
import { SetupTeam } from '../features/orgs/SetupTeam'
import { Welcome } from '../features/orgs/Welcome'
import { NotFound } from '../features/NotFound'
import { AppShell } from './AppShell'
import { Gate, SignedInOnly } from './Gate'
import { StaffGate } from '../features/staff/StaffGate'
import { StaffShell } from '../features/staff/StaffShell'
import {
  BetaPage,
  CaseDrafts,
  CasePage,
  ChangesPage,
  CookiesPage,
  DefectDetailPage,
  DefectsList,
  DraftReview,
  InboxPage,
  NewDefectPage,
  NewRequirementPage,
  PlanDiff,
  PlanEditor,
  PlanPage,
  PlansList,
  PrivacyPage,
  ProjectHome,
  ProjectsList,
  ReleasePage,
  ReleasesList,
  ReportBugPage,
  RequirementPage,
  RequirementsList,
  RunPage,
  RunsList,
  ScreenSetPage,
  ScreensList,
  SecurityPage,
  SettingsPage,
  SharedReportPage,
  SourcesList,
  StaffAiPage,
  StaffAuditPage,
  StaffBetaPage,
  StaffFlagsPage,
  StaffJobsPage,
  StaffOrgsPage,
  StaffOverviewPage,
  StaffUsersPage,
  TermsPage,
} from './lazyPages'

function RouteError() {
  const error = useRouteError()
  console.error(error)
  return (
    <ErrorState
      as="h1"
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
  // Apply for the private beta: public, signed in or not.
  { path: '/beta', element: page(<BetaPage />) },
  // Public legal & security pages (M9-10)
  { path: '/privacy', element: page(<PrivacyPage />) },
  { path: '/terms', element: page(<TermsPage />) },
  { path: '/security', element: page(<SecurityPage />) },
  { path: '/cookies', element: page(<CookiesPage />) },
  // A share link: no sign-in, the token in the address is the credential.
  { path: '/shared/:token', element: page(<SharedReportPage />) },
  { path: '/sign-in', element: <SignIn /> },
  { path: '/sign-up', element: <SignUp /> },
  { path: '/two-step', element: <TwoStep /> },
  { path: '/verify-email/:key', element: <VerifyEmail /> },
  { path: '/reset-password', element: <RequestReset /> },
  { path: '/reset-password/:key', element: <ResetPassword /> },
  { path: '/two-step/setup', element: <SignedInOnly><EnrolTotp /></SignedInOnly> },
  { path: '/welcome', element: <SignedInOnly><Welcome /></SignedInOnly> },
  { path: '/welcome/project', element: <Gate><SetupProject /></Gate> },
  { path: '/welcome/team', element: <Gate><SetupTeam /></Gate> },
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
      { path: 'beta', element: page(<StaffBetaPage />) },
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
