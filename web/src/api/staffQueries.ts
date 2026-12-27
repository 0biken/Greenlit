import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from './client'
import type { components } from './schema'

export type StaffOverview = components['schemas']['StaffOverview']
export type StaffOrgSummary = components['schemas']['StaffOrgSummary']
export type StaffOrgCreate = components['schemas']['StaffOrgCreate']
export type StaffOrgUpdate = components['schemas']['PatchedStaffOrgUpdate']
export type StaffAiControls = components['schemas']['StaffAiControls']
export type StaffAiControlsUpdate = components['schemas']['PatchedStaffAiControlsUpdate']
export type StaffOrgFlags = components['schemas']['StaffOrgFlags']
export type StaffOrgFlagsUpdate = components['schemas']['StaffOrgFlagsUpdate']
export type StaffJob = components['schemas']['StaffJob']
export type StaffUser = components['schemas']['StaffUser']
export type StaffAuditEvent = components['schemas']['StaffAuditEvent']
export type StaffAccessReviewRow = components['schemas']['StaffAccessReviewRow']
export type StaffComplianceSummary = components['schemas']['StaffComplianceSummary']
export type StaffBetaApplication = components['schemas']['StaffBetaApplication']
export type StaffBetaApplicationList = components['schemas']['StaffBetaApplicationList']
export type StaffBetaAccept = components['schemas']['StaffBetaAccept']
export type BetaStatus = StaffBetaApplication['status']
export type StaffExportNotified = components['schemas']['StaffExportNotified']

export const staffKeys = {
  overview: ['staff', 'overview'] as const,
  orgs: (q = '', status = '', tier = '') => ['staff', 'orgs', q, status, tier] as const,
  beta: (status: BetaStatus) => ['staff', 'beta', status] as const,
  org: (id: string) => ['staff', 'org', id] as const,
  ai: (id: string) => ['staff', 'ai', id] as const,
  flags: (id: string) => ['staff', 'flags', id] as const,
  jobs: (state = '', kind = '', orgId = '') => ['staff', 'jobs', state, kind, orgId] as const,
  users: (q = '', blocked = false) => ['staff', 'users', q, blocked] as const,
  audit: (q = '', action = '', orgId = '') => ['staff', 'audit', q, action, orgId] as const,
  compliance: ['staff', 'compliance'] as const,
  accessReview: ['staff', 'access-review'] as const,
}

export async function downloadStaffCsv(path: string, filename: string): Promise<void> {
  const response = await fetch(path, {
    method: 'GET',
    headers: { Accept: 'text/csv' },
    credentials: 'same-origin',
  })
  if (!response.ok) {
    throw new ApiError(response.status, await response.text())
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function useStaffOverview() {
  return useQuery({
    queryKey: staffKeys.overview,
    queryFn: () => api<StaffOverview>('/api/staff/overview/', { noOrg: true }),
  })
}

export function useStaffOrgs(q = '', status = '', planTier = '') {
  const params = new URLSearchParams()
  if (q.trim()) params.set('q', q.trim())
  if (status) params.set('status', status)
  if (planTier) params.set('plan_tier', planTier)
  const qs = params.toString()
  return useQuery({
    queryKey: staffKeys.orgs(q, status, planTier),
    queryFn: () => api<StaffOrgSummary[]>(`/api/staff/orgs/${qs ? `?${qs}` : ''}`, { noOrg: true }),
  })
}

export function useOnboardBetaOrg() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: StaffOrgCreate) =>
      api<StaffOrgSummary>('/api/staff/orgs/', { method: 'POST', body, noOrg: true }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useUpdateStaffOrg(orgId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: StaffOrgUpdate) =>
      api<StaffOrgSummary>(`/api/staff/orgs/${encodeURIComponent(orgId)}/`, {
        method: 'PATCH',
        body,
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useSoftDeleteStaffOrg(orgId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { confirm_slug: string; reason: string }) =>
      api<StaffOrgSummary>(`/api/staff/orgs/${encodeURIComponent(orgId)}/soft-delete/`, {
        method: 'POST',
        body,
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useRestoreStaffOrg(orgId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { confirm_slug: string; reason: string }) =>
      api<StaffOrgSummary>(`/api/staff/orgs/${encodeURIComponent(orgId)}/restore/`, {
        method: 'POST',
        body,
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useGrantAiCredits(orgId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { grant_credits: number; reason: string }) =>
      api<StaffOrgSummary>(`/api/staff/orgs/${encodeURIComponent(orgId)}/ai-credits/`, {
        method: 'POST',
        body,
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useNotifyOrgExport(orgId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (reason: string) =>
      api<StaffExportNotified>(`/api/staff/orgs/${encodeURIComponent(orgId)}/notify-export/`, {
        method: 'POST',
        body: { reason },
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useSendOwnerInvite(orgId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { email: string; reason: string }) =>
      api<null>(`/api/staff/orgs/${encodeURIComponent(orgId)}/owner-invite/`, {
        method: 'POST',
        body,
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff', 'audit'] })
    },
  })
}

export function useStaffAiControls(orgId: string | null) {
  return useQuery({
    queryKey: staffKeys.ai(orgId ?? ''),
    enabled: Boolean(orgId),
    queryFn: () =>
      api<StaffAiControls>(`/api/staff/orgs/${encodeURIComponent(orgId!)}/ai-controls/`, {
        noOrg: true,
      }),
  })
}

export function useUpdateStaffAiControls(orgId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: StaffAiControlsUpdate) =>
      api<StaffAiControls>(`/api/staff/orgs/${encodeURIComponent(orgId)}/ai-controls/`, {
        method: 'PATCH',
        body,
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useStaffOrgFlags(orgId: string | null) {
  return useQuery({
    queryKey: staffKeys.flags(orgId ?? ''),
    enabled: Boolean(orgId),
    queryFn: () =>
      api<StaffOrgFlags>(`/api/staff/orgs/${encodeURIComponent(orgId!)}/flags/`, { noOrg: true }),
  })
}

export function useUpdateStaffOrgFlags(orgId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: StaffOrgFlagsUpdate) =>
      api<StaffOrgFlags>(`/api/staff/orgs/${encodeURIComponent(orgId)}/flags/`, {
        method: 'PUT',
        body,
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
      void client.invalidateQueries({ queryKey: ['org'] })
    },
  })
}

export function useStaffJobs(state = '', kind = '', orgId = '') {
  const params = new URLSearchParams()
  if (state) params.set('state', state)
  if (kind.trim()) params.set('kind', kind.trim())
  if (orgId) params.set('org_id', orgId)
  const qs = params.toString()
  return useQuery({
    queryKey: staffKeys.jobs(state, kind, orgId),
    queryFn: () => api<StaffJob[]>(`/api/staff/jobs/${qs ? `?${qs}` : ''}`, { noOrg: true }),
    refetchInterval: (query) =>
      query.state.data?.some((j) => j.state === 'queued' || j.state === 'running') ? 4_000 : 15_000,
  })
}

export function useRerunStaffJob() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ jobId, orgId, reason }: { jobId: string; orgId: string; reason: string }) =>
      api<StaffJob>(`/api/staff/jobs/${encodeURIComponent(jobId)}/rerun/`, {
        method: 'POST',
        body: { org_id: orgId, reason },
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useBulkRerunStaffJobs() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      jobs,
      reason,
    }: {
      jobs: { jobId: string; orgId: string }[]
      reason: string
    }) => {
      const results = await Promise.allSettled(
        jobs.map(({ jobId, orgId }) =>
          api<StaffJob>(`/api/staff/jobs/${encodeURIComponent(jobId)}/rerun/`, {
            method: 'POST',
            body: { org_id: orgId, reason },
            noOrg: true,
          }),
        ),
      )
      const succeeded = results.filter((r) => r.status === 'fulfilled').length
      const firstRejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
      if (succeeded === 0 && firstRejected) {
        throw firstRejected.reason
      }
      return { succeeded, failed: results.length - succeeded }
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useStaffUsers(q = '', blocked = false) {
  const params = new URLSearchParams()
  if (q.trim()) params.set('q', q.trim())
  if (blocked) params.set('blocked', '1')
  const qs = params.toString()
  return useQuery({
    queryKey: staffKeys.users(q, blocked),
    queryFn: () => api<StaffUser[]>(`/api/staff/users/${qs ? `?${qs}` : ''}`, { noOrg: true }),
  })
}

export function useUpdateStaffUser(userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { is_active: boolean; reason: string }) =>
      api<StaffUser>(`/api/staff/users/${encodeURIComponent(userId)}/`, {
        method: 'PATCH',
        body,
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useEndStaffUserSessions(userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (reason: string) =>
      api<null>(`/api/staff/users/${encodeURIComponent(userId)}/end-sessions/`, {
        method: 'POST',
        body: { reason },
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff', 'audit'] })
    },
  })
}

export function useClearUserBounce(userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (reason: string) =>
      api<StaffUser>(`/api/staff/users/${encodeURIComponent(userId)}/clear-bounce/`, {
        method: 'POST',
        body: { reason },
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useStaffAudit(q = '', action = '', orgId = '') {
  const params = new URLSearchParams()
  if (q.trim()) params.set('q', q.trim())
  if (action.trim()) params.set('action', action.trim())
  if (orgId) params.set('target_org_id', orgId)
  const qs = params.toString()
  return useQuery({
    queryKey: staffKeys.audit(q, action, orgId),
    queryFn: () =>
      api<StaffAuditEvent[]>(`/api/staff/audit/${qs ? `?${qs}` : ''}`, { noOrg: true }),
  })
}

export function useStaffCompliance() {
  return useQuery({
    queryKey: staffKeys.compliance,
    queryFn: () => api<StaffComplianceSummary>('/api/staff/compliance/', { noOrg: true }),
  })
}

export function useRecordBackupDrill() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (reason: string) =>
      api<StaffAuditEvent>('/api/staff/ops/backup-drill/', {
        method: 'POST',
        body: { reason },
        noOrg: true,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useStaffAccessReview() {
  return useQuery({
    queryKey: staffKeys.accessReview,
    queryFn: () => api<StaffAccessReviewRow[]>('/api/staff/access-review/', { noOrg: true }),
  })
}

export function useBetaApplications(status: BetaStatus) {
  return useQuery({
    queryKey: staffKeys.beta(status),
    queryFn: () => api<StaffBetaApplicationList>(`/api/staff/beta-applications/?status=${status}`, { noOrg: true }),
    // Keeps the tab counts on screen while another tab loads.
    placeholderData: keepPreviousData,
  })
}

/** Refreshes on failure too: the usual failure is that someone else decided first. */
function useBetaDecision<Body, Result>(id: string, action: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: Body) =>
      api<Result>(`/api/staff/beta-applications/${encodeURIComponent(id)}/${action}/`, {
        method: 'POST',
        body,
        noOrg: true,
      }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export const useAcceptBetaApplication = (id: string) =>
  useBetaDecision<StaffBetaAccept, StaffBetaApplication>(id, 'accept')
export const useDeclineBetaApplication = (id: string) =>
  useBetaDecision<{ reason: string }, StaffBetaApplication>(id, 'decline')
export const useReopenBetaApplication = (id: string) =>
  useBetaDecision<{ reason: string }, StaffBetaApplication>(id, 'reopen')
export const useResendBetaInvite = (id: string) => useBetaDecision<{ reason: string }, void>(id, 'resend-invite')
