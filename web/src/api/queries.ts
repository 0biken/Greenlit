import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, api, download, getCurrentOrg } from './client'
import type {
  CaseDetail,
  CaseDraftsDetail,
  CaseEdit,
  CaseWrite,
  ChangeRequest,
  ChangeTask,
  DefectDetail,
  DefectRow,
  DefectWrite,
  Inbox,
  Outcome,
  PlanDetail,
  PlanDiff,
  PlanRow,
  PlanVersionDetail,
  ProjectSummary,
  Recommendation,
  ReleaseDetail,
  ReleaseRow,
  ReportSection,
  RequirementDetail,
  RequirementRow,
  RequirementWrite,
  RunDetail,
  RunRow,
  SourceDetail,
  SourceRow,
  ShareLink,
  ShareLinkCreated,
  SharedReport,
  Severity,
  TrackerStatus,
} from './records'
import type { components } from './schema'

export type Me = components['schemas']['Me']
export type AiUsage = components['schemas']['AiUsage']
export type SearchResult = components['schemas']['SearchResult']
export type TrashItem = components['schemas']['TrashItem']
export type ProjectMetrics = components['schemas']['ProjectMetrics']
export type Project = components['schemas']['Project']
export type Member = components['schemas']['Member']

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // A 404 means "not yours or not there"; asking again will not change that.
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
})

// Keys include the organisation so switching never shows another organisation's data.
const org = () => getCurrentOrg() ?? '-'

export const keys = {
  me: ['me'] as const,
  aiUsage: () => ['org', org(), 'ai-usage'] as const,
  trash: () => ['org', org(), 'trash'] as const,
  search: (q: string) => ['org', org(), 'search', q] as const,
  projects: () => ['org', org(), 'projects'] as const,
  projectMetrics: (key: string) => ['org', org(), 'project', key, 'metrics'] as const,
  projectDetail: (key: string) => ['org', org(), 'project', key, 'detail'] as const,
  members: () => ['org', org(), 'members'] as const,
  invites: () => ['org', org(), 'invites'] as const,
  inbox: (snoozed: boolean) => ['org', org(), 'inbox', snoozed] as const,
  summary: (key: string) => ['org', org(), 'project', key, 'summary'] as const,
  release: (key: string, version: string) => ['org', org(), 'project', key, 'release', version] as const,
  projectMembers: (key: string) => ['org', org(), 'project', key, 'members'] as const,
  defects: (key: string, filters: DefectFilters) => ['org', org(), 'project', key, 'defects', filters] as const,
  defect: (key: string, id: string) => ['org', org(), 'project', key, 'defect', id] as const,
  releases: (key: string) => ['org', org(), 'project', key, 'releases'] as const,
  screenSets: (key: string) => ['org', org(), 'project', key, 'screens'] as const,
  screenSet: (key: string, id: string) => ['org', org(), 'project', key, 'screens', id] as const,
  recommendations: (key: string, version = '') =>
    ['org', org(), 'project', key, 'recommendations', version] as const,
  plans: (key: string) => ['org', org(), 'project', key, 'plans'] as const,
  plan: (key: string, id: string) => ['org', org(), 'project', key, 'plan', id] as const,
  planVersion: (key: string, id: string, version: string) =>
    ['org', org(), 'project', key, 'plan', id, 'version', version] as const,
  planDiff: (key: string, id: string, from: string, to: string) =>
    ['org', org(), 'project', key, 'plan', id, 'diff', from, to] as const,
  caseDrafts: (key: string, id: string) => ['org', org(), 'project', key, 'plan', id, 'case-drafts'] as const,
  testCase: (key: string, id: string) => ['org', org(), 'project', key, 'case', id] as const,
  requirements: (key: string, filters: RequirementFilters) =>
    ['org', org(), 'project', key, 'requirements', filters] as const,
  requirement: (key: string, id: string) => ['org', org(), 'project', key, 'requirement', id] as const,
  sources: (key: string) => ['org', org(), 'project', key, 'sources'] as const,
  source: (key: string, id: string) => ['org', org(), 'project', key, 'source', id] as const,
  runs: (key: string) => ['org', org(), 'project', key, 'runs'] as const,
  run: (key: string, id: string) => ['org', org(), 'project', key, 'run', id] as const,
  shareLinks: (key: string, version: string) => ['org', org(), 'project', key, 'release', version, 'links'] as const,
  changes: (key: string) => ['org', org(), 'project', key, 'changes'] as const,
  job: (id: string) => ['org', org(), 'job', id] as const,
  shared: (token: string) => ['shared', token] as const,
}

export const useMe = (enabled = true) =>
  useQuery({ queryKey: keys.me, queryFn: () => api<Me>('/api/me/', { noOrg: true }), enabled })

export function useUpdateMe() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { name?: string; time_zone?: string }) =>
      api<Me>('/api/me/', { method: 'PATCH', body, noOrg: true }),
    onSuccess: (updated) => {
      qc.setQueryData(keys.me, updated)
    },
  })
}

export const useAiUsage = () =>
  useQuery({ queryKey: keys.aiUsage(), queryFn: () => api<AiUsage>('/api/ai/usage/') })

export const useTrash = (enabled = true) =>
  useQuery({ queryKey: keys.trash(), queryFn: () => api<TrashItem[]>('/api/trash/'), enabled })

export function useRestoreTrash() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { kind: TrashItem['kind']; id: string }) =>
      api('/api/trash/restore/', { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.trash() })
      void qc.invalidateQueries({ queryKey: keys.projects() })
    },
  })
}

export const useSearch = (q: string) => {
  const trimmed = q.trim()
  return useQuery({
    queryKey: keys.search(trimmed),
    queryFn: () => api<SearchResult[]>(`/api/search/?q=${encodeURIComponent(trimmed)}`),
    enabled: trimmed.length >= 2,
    staleTime: 15_000,
  })
}

export const useProjectMetrics = (key: string) =>
  useQuery({
    queryKey: keys.projectMetrics(key),
    queryFn: () => api<ProjectMetrics>(`${project(key)}/metrics/`),
  })

export const useProjects = () => useQuery({ queryKey: keys.projects(), queryFn: () => api<Project[]>('/api/projects/') })

// ---- change requests (M11-09) -----------------------------------------------------------------

const changesUrl = (key: string) => `/api/projects/${encodeURIComponent(key)}/changes/`

export const useChanges = (key: string) =>
  useQuery({ queryKey: keys.changes(key), queryFn: () => api<ChangeRequest[]>(changesUrl(key)) })

export const useJobProgress = (id: string | null) =>
  useQuery({
    queryKey: keys.job(id ?? ''),
    queryFn: () => api<components['schemas']['Job']>(`/api/jobs/${encodeURIComponent(id!)}/`),
    enabled: Boolean(id),
    refetchInterval: (query) =>
      (query.state.data?.state === 'queued' || query.state.data?.state === 'running' ? 1500 : false),
  })

export function useCreateChange(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: components['schemas']['ChangeInput']) =>
      api<ChangeRequest>(changesUrl(key), { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

function changeUrl(key: string, id: string) {
  return `${changesUrl(key)}${encodeURIComponent(id)}/`
}

export function useChangeAction(key: string, id: string, action: 'replan' | 'decision' | 'tasks') {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<ChangeRequest | ChangeTask>(`${changeUrl(key, id)}${action}/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

export function useReviewChangeTask(key: string, changeId: string, taskId: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: components['schemas']['PatchedTaskReview']) =>
      api<ChangeTask>(`${changeUrl(key, changeId)}tasks/${encodeURIComponent(taskId)}/review/`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: invalidate,
  })
}

export function useAssignChangeTask(key: string, changeId: string, taskId: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (assignee_id: string | null) =>
      api<ChangeTask>(`${changeUrl(key, changeId)}tasks/${encodeURIComponent(taskId)}/assign/`, {
        method: 'POST',
        body: { assignee_id },
      }),
    onSuccess: invalidate,
  })
}

export function useCompleteChangeTask(key: string, changeId: string, taskId: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (done: boolean) =>
      api<ChangeTask>(`${changeUrl(key, changeId)}tasks/${encodeURIComponent(taskId)}/done/`, {
        method: 'POST',
        body: { done },
      }),
    onSuccess: invalidate,
  })
}

export const useMembers = () => useQuery({ queryKey: keys.members(), queryFn: () => api<Member[]>('/api/members/') })

export const useInbox = (snoozed = false) =>
  useQuery({
    queryKey: keys.inbox(snoozed),
    queryFn: () => api<Inbox>(`/api/inbox/${snoozed ? '?snoozed=1' : ''}`),
    // Keep showing the last loaded copy if a refresh fails (UX: Inbox error state).
    placeholderData: (previous) => previous,
  })

export const useProjectSummary = (key: string) =>
  useQuery({
    queryKey: keys.summary(key),
    queryFn: () => api<ProjectSummary>(`/api/projects/${encodeURIComponent(key)}/summary/`),
  })

const releaseApi = (key: string, version: string) =>
  `/api/projects/${encodeURIComponent(key)}/releases/${encodeURIComponent(version)}/`

export const useRelease = (key: string, version: string) =>
  useQuery({
    queryKey: keys.release(key, version),
    queryFn: () => api<ReleaseDetail>(releaseApi(key, version)),
    // While the AI drafts the report, check back until the job is done.
    refetchInterval: (query) => (query.state.data?.report.job?.running ? BUSY_EVERY_MS : false),
  })

/** Draft the release report with AI (F5); the page polls the job through useRelease. */
export function useDraftReport(key: string, version: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: () => api<ReleaseDetail>(`${releaseApi(key, version)}report/draft/`, { method: 'POST' }),
    onSuccess: invalidate,
  })
}

export type ReportEdit = { summary: string; sections: ReportSection[] }

/** Save a person's edit of the report, or discard the draft (body null). */
export function useEditReport(key: string, version: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: ReportEdit | null) =>
      api<ReleaseDetail>(`${releaseApi(key, version)}report/`, body ? { method: 'PATCH', body } : { method: 'DELETE' }),
    onSuccess: invalidate,
  })
}

/** What to do next (FR-RPT-06), for the project or one release. */
export const useRecommendations = (key: string, version = '') =>
  useQuery({
    queryKey: keys.recommendations(key, version),
    queryFn: () =>
      api<Recommendation[]>(
        `/api/projects/${encodeURIComponent(key)}/recommendations/${version ? `?release=${encodeURIComponent(version)}` : ''}`,
      ),
  })

export function useEditRelease(key: string, version: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: { due?: string | null; version?: string }) =>
      api<ReleaseDetail>(`/api/projects/${encodeURIComponent(key)}/releases/${encodeURIComponent(version)}/`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: invalidate,
  })
}

/** Everything that can change when work is done: inbox, dashboards, releases. */
function useInvalidateWork() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: ['org', org()] })
}

export function useSnooze() {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: ({ id, reason, until }: { id: string; reason: string; until: string }) =>
      api(`/api/inbox/${id}/snooze/`, { method: 'POST', body: { reason, until } }),
    onSuccess: invalidate,
  })
}

export function useUnsnooze() {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (id: string) => api(`/api/inbox/${id}/unsnooze/`, { method: 'POST' }),
    onSuccess: invalidate,
  })
}

type UploadStarted = components['schemas']['UploadStarted']

/** Send one file through the file service: ask for a place, send the bytes, confirm. */
export async function uploadFile(
  projectKey: string,
  file: File,
  kind: 'evidence' | 'prd' | 'qa_report' | 'screenshot',
): Promise<string> {
  const started = await api<UploadStarted>(`/api/projects/${encodeURIComponent(projectKey)}/files/`, {
    method: 'POST',
    body: { kind, name: file.name, size: file.size },
  })
  const { method, url, fields, headers } = started.upload
  let body: BodyInit = file
  if (method === 'POST') {
    // Object storage takes a form post: its signed fields first, the file last.
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) form.append(name, value)
    form.append('file', file)
    body = form
  }
  const sent = await fetch(url, { method, headers: method === 'POST' ? undefined : headers, body })
  if (!sent.ok) throw new ApiError(sent.status, null, 'upload')
  await api(`/api/files/${started.file.id}/complete/`, { method: 'POST' })
  return started.file.id
}

export const uploadEvidence = (projectKey: string, file: File) => uploadFile(projectKey, file, 'evidence')

export type RetestInput = {
  projectKey: string
  displayId: string
  outcome: 'passed' | 'failed'
  files: File[]
  /** Called as each file starts and finishes, for the per-file progress lines. */
  onProgress?: (index: number, state: 'uploading' | 'attached') => void
}

export function useRetest() {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: async ({ projectKey, displayId, outcome, files, onProgress }: RetestInput) => {
      const ids: string[] = []
      for (const [index, file] of files.entries()) {
        onProgress?.(index, 'uploading')
        ids.push(await uploadEvidence(projectKey, file))
        onProgress?.(index, 'attached')
      }
      return api(
        `/api/projects/${encodeURIComponent(projectKey)}/defects/${encodeURIComponent(displayId)}/retests/`,
        { method: 'POST', body: { outcome, evidence_file_ids: ids } },
      )
    },
    onSuccess: invalidate,
  })
}

/** The server's own words for a refused request, when it gave any. */
export function serverMessage(error: unknown): string | null {
  if (!(error instanceof ApiError) || !error.body) return null
  if (typeof error.body === 'string') return error.body.trim() || null
  if (typeof error.body !== 'object') return null
  const body = error.body as Record<string, unknown>
  if (typeof body.detail === 'string') return body.detail
  const parts: string[] = []
  for (const [key, val] of Object.entries(body)) {
    if (key === 'code') continue
    if (typeof val === 'string' && val.trim()) {
      parts.push(`${key}: ${val.trim()}`)
    } else if (Array.isArray(val)) {
      const msgs = val.filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
      if (msgs.length) parts.push(`${key}: ${msgs.join(', ')}`)
    }
  }
  if (parts.length === 1) {
    const idx = parts[0].indexOf(': ')
    return idx >= 0 ? parts[0].slice(idx + 2) : parts[0]
  }
  return parts.length ? parts.join(' · ') : null
}

export function useSignOff(key: string, version: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (reason: string | null) =>
      api<ReleaseDetail>(
        `/api/projects/${encodeURIComponent(key)}/releases/${encodeURIComponent(version)}/sign-off/`,
        { method: 'POST', body: { reason } },
      ),
    onSuccess: invalidate,
  })
}

// ---- defects -------------------------------------------------------------------------------

export type DefectFilters = { state?: string; severity?: string; q?: string }
export type ProjectMember = components['schemas']['ProjectMember']

const project = (key: string) => `/api/projects/${encodeURIComponent(key)}`
const defectUrl = (key: string, id: string) => `${project(key)}/defects/${encodeURIComponent(id)}/`

export const useProjectMembers = (key: string) =>
  useQuery({ queryKey: keys.projectMembers(key), queryFn: () => api<ProjectMember[]>(`${project(key)}/members/`) })

export const useDefects = (key: string, filters: DefectFilters) =>
  useQuery({
    queryKey: keys.defects(key, filters),
    queryFn: () => {
      const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][])
      return api<DefectRow[]>(`${project(key)}/defects/${query.size ? `?${query}` : ''}`)
    },
    placeholderData: (previous) => previous,
  })

export const useDefect = (key: string, id: string) =>
  useQuery({
    queryKey: keys.defect(key, id),
    queryFn: () => api<DefectDetail>(defectUrl(key, id)),
    // A bug reported from evidence is written up by a job: look again until it is done.
    refetchInterval: (q) => {
      const t = q.state.data?.triage
      return t && q.state.data?.review_state === 'draft' && (t.state === 'waiting' || t.state === 'drafting')
        ? 2000
        : false
    },
  })

export type DefectInput = Omit<DefectWrite, 'evidence_file_ids'> & { files?: File[] }

export function useCreateDefect(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: async ({ files = [], ...body }: DefectInput) => {
      const ids: string[] = []
      for (const file of files) ids.push(await uploadEvidence(key, file))
      return api<DefectDetail>(`${project(key)}/defects/`, {
        method: 'POST',
        body: { ...body, evidence_file_ids: ids },
      })
    },
    onSuccess: invalidate,
  })
}

export function useEditDefect(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: Partial<DefectWrite>) => api<DefectDetail>(defectUrl(key, id), { method: 'PATCH', body }),
    onSuccess: invalidate,
  })
}

export function useAssignDefect(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (assigneeId: string | null) =>
      api<DefectDetail>(`${defectUrl(key, id)}assign/`, { method: 'POST', body: { assignee_id: assigneeId } }),
    onSuccess: invalidate,
  })
}

export function useSetDefectStatus(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (status: TrackerStatus) => api(`${defectUrl(key, id)}status/`, { method: 'POST', body: { status } }),
    onSuccess: invalidate,
  })
}

export function useDecideDefect(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: { decision: 'wont_fix' | 'deferred'; reason: string }) =>
      api(`${defectUrl(key, id)}decision/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

export type ReportBugInput = { note: string; files: File[]; release?: string | null; found_in_result?: string | null }

/** Report a bug from screenshots or a recording (FR-DEF-07): filed at once as Needs triage. */
export function useReportBug(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: async ({ files, ...body }: ReportBugInput) => {
      const ids: string[] = []
      for (const file of files) ids.push(await uploadEvidence(key, file))
      return api<DefectDetail>(`${project(key)}/defects/report/`, {
        method: 'POST',
        body: { ...body, evidence_file_ids: ids },
      })
    },
    onSuccess: invalidate,
  })
}

export type TriageInput = {
  severity: Severity
  assignee_id?: string | null
  title?: string
  area?: string
}

/** Confirm, dismiss or write up again a bug in Needs triage (FR-DEF-08). */
export function useTriageDefect(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (
      a:
        | { do: 'confirm'; body: TriageInput }
        | { do: 'dismiss'; reason: string }
        | { do: 'write_up' }
        | { do: 'merge'; target: string },
    ) =>
      a.do === 'confirm'
        ? api<DefectDetail>(`${defectUrl(key, id)}triage/`, { method: 'POST', body: a.body })
        : a.do === 'dismiss'
          ? api<DefectDetail>(`${defectUrl(key, id)}dismiss/`, { method: 'POST', body: { reason: a.reason } })
          : a.do === 'write_up'
            ? api<DefectDetail>(`${defectUrl(key, id)}write-up/`, { method: 'POST' })
            : api<DefectDetail>(`${defectUrl(key, id)}merge/`, { method: 'POST', body: { target: a.target } }),
    onSuccess: invalidate,
  })
}

/** A short-lived link to a stored file. Files still being scanned are not served yet (409). */
export const fileDownloadUrl = async (fileId: string) =>
  (await api<components['schemas']['Download']>(`/api/files/${fileId}/download/`)).url

// ---- releases, plans and runs ----------------------------------------------------------------

export const useReleases = (key: string) =>
  useQuery({ queryKey: keys.releases(key), queryFn: () => api<ReleaseRow[]>(`${project(key)}/releases/`) })

export const usePlans = (key: string, enabled = true) =>
  useQuery({ queryKey: keys.plans(key), queryFn: () => api<PlanRow[]>(`${project(key)}/plans/`), enabled })

export const useRuns = (key: string) =>
  useQuery({ queryKey: keys.runs(key), queryFn: () => api<RunRow[]>(`${project(key)}/runs/`) })

export const useRun = (key: string, id: string) =>
  useQuery({
    queryKey: keys.run(key, id),
    queryFn: () => api<RunDetail>(`${project(key)}/runs/${encodeURIComponent(id)}/`),
    // The run screen keeps its own copy of what was typed; do not swap it out mid-run.
    refetchOnWindowFocus: false,
  })

export function useCreateRelease(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: { version: string; due?: string | null }) =>
      api<ReleaseRow>(`${project(key)}/releases/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

export function useStartRun(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: { plan: number; release: string; build: string; environment: string }) =>
      api<RunDetail>(`${project(key)}/runs/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

/** Save one result. PUT, so sending it again after a dropped connection is harmless. */
export const saveResult = (key: string, run: number, resultId: string, outcome: Outcome, note: string) =>
  api(`${project(key)}/runs/${run}/results/${resultId}/`, { method: 'PUT', body: { outcome, note } })

export async function attachResultEvidence(key: string, run: number, resultId: string, files: File[]) {
  const ids: string[] = []
  for (const file of files) ids.push(await uploadEvidence(key, file))
  return api<components['schemas']['RunEvidence'][]>(
    `${project(key)}/runs/${run}/results/${resultId}/evidence/`,
    { method: 'POST', body: { file_ids: ids } },
  )
}

export function useCompleteRun(key: string, run: number) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: () => api<RunDetail>(`${project(key)}/runs/${run}/complete/`, { method: 'POST' }),
    onSuccess: invalidate,
  })
}

// ---- signed report: PDF and share links --------------------------------------------------------

const releaseUrl = (key: string, version: string) => `${project(key)}/releases/${encodeURIComponent(version)}`

export const downloadReportPdf = (key: string, version: string) => download(`${releaseUrl(key, version)}/report.pdf`)

export const useShareLinks = (key: string, version: string, enabled: boolean) =>
  useQuery({
    queryKey: keys.shareLinks(key, version),
    queryFn: () => api<ShareLink[]>(`${releaseUrl(key, version)}/share-links/`),
    enabled,
  })

export function useCreateShareLink(key: string, version: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<ShareLinkCreated>(`${releaseUrl(key, version)}/share-links/`, { method: 'POST', body: {} }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.shareLinks(key, version) }),
  })
}

export function useRevokeShareLink(key: string, version: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api(`${releaseUrl(key, version)}/share-links/${id}/`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.shareLinks(key, version) }),
  })
}

/** What a share link shows. No sign-in and no organisation: the token is the credential. */
export const useSharedReport = (token: string) =>
  useQuery({
    queryKey: keys.shared(token),
    queryFn: () => api<SharedReport>(`/api/shared/${encodeURIComponent(token)}/`, { noOrg: true }),
    retry: false,
  })

export const downloadSharedPdf = (token: string) =>
  download(`/api/shared/${encodeURIComponent(token)}/report.pdf`, { noOrg: true })

// ---- requirements ------------------------------------------------------------------------------

export type RequirementFilters = { q?: string; priority?: string; coverage?: string; state?: string }

const requirementUrl = (key: string, id: string) => `${project(key)}/requirements/${encodeURIComponent(id)}/`

export const useRequirements = (key: string, filters: RequirementFilters = {}, enabled = true) =>
  useQuery({
    queryKey: keys.requirements(key, filters),
    queryFn: () => {
      const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][])
      return api<RequirementRow[]>(`${project(key)}/requirements/${query.size ? `?${query}` : ''}`)
    },
    placeholderData: (previous) => previous,
    enabled,
  })

export const useRequirement = (key: string, id: string) =>
  useQuery({ queryKey: keys.requirement(key, id), queryFn: () => api<RequirementDetail>(requirementUrl(key, id)) })

export function useCreateRequirement(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: RequirementWrite) =>
      api<RequirementDetail>(`${project(key)}/requirements/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

export function useEditRequirement(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: Partial<RequirementWrite>) =>
      api<RequirementDetail>(requirementUrl(key, id), { method: 'PATCH', body }),
    onSuccess: invalidate,
  })
}

// ---- plans, versions and cases -----------------------------------------------------------------

const planUrl = (key: string, id: string | number) => `${project(key)}/plans/${encodeURIComponent(id)}/`

export const usePlan = (key: string, id: string) =>
  useQuery({ queryKey: keys.plan(key, id), queryFn: () => api<PlanDetail>(planUrl(key, id)) })

export const usePlanVersion = (key: string, id: string, version: string, enabled = true) =>
  useQuery({
    queryKey: keys.planVersion(key, id, version),
    queryFn: () => api<PlanVersionDetail>(`${planUrl(key, id)}versions/${encodeURIComponent(version)}/`),
    enabled,
  })

export const usePlanDiff = (key: string, id: string, from: string, to: string, unchanged: boolean) =>
  useQuery({
    queryKey: [...keys.planDiff(key, id, from, to), unchanged],
    queryFn: () => {
      const query = new URLSearchParams({ from, to, ...(unchanged ? { unchanged: '1' } : {}) })
      return api<PlanDiff>(`${planUrl(key, id)}diff/?${query}`)
    },
    enabled: Boolean(from && to),
  })

export const useCase = (key: string, id: string) =>
  useQuery({
    queryKey: keys.testCase(key, id),
    queryFn: () => api<CaseDetail>(`${project(key)}/cases/${encodeURIComponent(id)}/`),
  })

export function useCreatePlan(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: { title: string; scope?: string }) =>
      api<PlanDetail>(`${project(key)}/plans/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

/** Open, discard, submit, approve and roll back: each answers with the plan as it now is. */
export function usePlanAction(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (action: PlanAction) => {
      const base = planUrl(key, id)
      switch (action.do) {
        case 'open':
          return api<PlanDetail>(`${base}draft/`, { method: 'POST' })
        case 'discard':
          return api<PlanDetail>(`${base}draft/`, { method: 'DELETE' })
        case 'submit':
          return api<PlanDetail>(`${base}draft/submit/`, { method: 'POST' })
        case 'approve':
          return api<PlanDetail>(`${base}draft/approve/`, { method: 'POST', body: { major: action.major } })
        case 'roll_back':
          return api<PlanDetail>(`${base}versions/${encodeURIComponent(action.version)}/roll-back/`, {
            method: 'POST',
          })
      }
    },
    onSuccess: invalidate,
  })
}

export type PlanAction =
  | { do: 'open' | 'discard' | 'submit' }
  | { do: 'approve'; major: boolean }
  | { do: 'roll_back'; version: string }

/** Add, edit, move or remove a case in the plan's draft. Each answers with the whole draft. */
export function useDraftCase(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (change: DraftChange) => {
      const base = `${planUrl(key, id)}draft/cases/`
      if (change.do === 'add') return api<PlanVersionDetail>(base, { method: 'POST', body: change.body })
      if (change.do === 'remove') return api<PlanVersionDetail>(`${base}${change.case}/`, { method: 'DELETE' })
      return api<PlanVersionDetail>(`${base}${change.case}/`, { method: 'PATCH', body: change.body })
    },
    onSuccess: invalidate,
  })
}

export type DraftChange =
  | { do: 'add'; body: CaseWrite }
  | { do: 'edit'; case: number; body: CaseEdit }
  | { do: 'remove'; case: number }

// ---- sources and draft review ------------------------------------------------------------------

/** While a document is being checked, read or drafted from, ask again every two seconds. */
const BUSY_EVERY_MS = 2000
const busy = (s: SourceRow) => s.state === 'waiting' || s.state === 'parsing' || Boolean(s.job?.running)

export const useSources = (key: string) =>
  useQuery({
    queryKey: keys.sources(key),
    queryFn: () => api<SourceRow[]>(`${project(key)}/sources/`),
    refetchInterval: (query) => (query.state.data?.some(busy) ? BUSY_EVERY_MS : false),
  })

export const useSource = (key: string, id: string) =>
  useQuery({
    queryKey: keys.source(key, id),
    queryFn: () => api<SourceDetail>(`${project(key)}/sources/${id}/`),
    refetchInterval: (query) => (query.state.data && busy(query.state.data) ? BUSY_EVERY_MS : false),
  })

/** Add a PRD or legacy QA report (uploaded first, through the file service), or pasted text. */
export function useAddSource(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: async (
      input: { title: string; text: string } | { file: File; kind?: 'prd' | 'qa_report' },
    ) => {
      const body = 'file' in input
        ? input.kind === 'qa_report'
          ? { qa_report_file_id: await uploadFile(key, input.file, 'qa_report') }
          : { file_id: await uploadFile(key, input.file, 'prd') }
        : { title: input.title, text: input.text }
      return api<SourceDetail>(`${project(key)}/sources/`, { method: 'POST', body })
    },
    onSuccess: invalidate,
  })
}

export function useAddScreenshotSet(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: async (input: { title: string; screens: { file: File; title: string }[] }) => {
      const screens: { file_id: string; title: string }[] = []
      for (const screen of input.screens) {
        screens.push({ file_id: await uploadFile(key, screen.file, 'screenshot'), title: screen.title })
      }
      return api<SourceDetail>(`${project(key)}/sources/`, {
        method: 'POST',
        body: { title: input.title, screens, test_data_confirmed: true },
      })
    },
    onSuccess: invalidate,
  })
}

export type ReviewAction =
  | { do: 'decide'; number: number; decision: 'accepted' | 'rejected'; reason?: string; viewed_ms?: number }
  | { do: 'accept_many'; numbers: number[]; viewed_ms?: number }
  | { do: 'edit'; number: number; body: Partial<RequirementWrite> }
  | { do: 'draft_again' }

/** Everything the draft review screen does to one source's drafts. */
export function useReview(key: string, sourceId: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (action: ReviewAction) => {
      const source = `${project(key)}/sources/${sourceId}/`
      switch (action.do) {
        case 'decide':
          return api(`${project(key)}/requirements/${action.number}/review/`, {
            method: 'POST',
            body: { decision: action.decision, reason: action.reason ?? '', viewed_ms: action.viewed_ms },
          })
        case 'accept_many':
          return api(`${source}accept/`, { method: 'POST', body: { numbers: action.numbers, viewed_ms: action.viewed_ms } })
        case 'edit':
          return api(requirementUrl(key, String(action.number)), { method: 'PATCH', body: action.body })
        case 'draft_again':
          return api(`${source}draft/`, { method: 'POST' })
      }
    },
    onSuccess: invalidate,
  })
}

/** Start importing human-reviewable defect drafts from a legacy QA report. */
export function useImportReport(key: string, sourceId: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: () =>
      api<SourceDetail>(`${project(key)}/sources/${sourceId}/import-report/`, { method: 'POST' }),
    onSuccess: invalidate,
  })
}

// ---- cases drafted by AI -----------------------------------------------------------------------

export const useCaseDrafts = (key: string, planId: string) =>
  useQuery({
    queryKey: keys.caseDrafts(key, planId),
    queryFn: () => api<CaseDraftsDetail>(`${planUrl(key, planId)}case-drafts/`),
    refetchInterval: (query) => (query.state.data?.job?.running ? BUSY_EVERY_MS : false),
  })

export type CaseReviewAction =
  | { do: 'draft_cases'; requirements?: number[] }
  | { do: 'decide'; number: number; decision: 'accepted' | 'rejected'; reason?: string; viewed_ms?: number }
  | { do: 'accept_many'; numbers: number[]; viewed_ms?: number }
  | { do: 'edit'; number: number; body: CaseEdit }

/** Everything the case review screen does to one plan's drafted cases. */
export function useCaseReview(key: string, planId: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (action: CaseReviewAction) => {
      const base = `${planUrl(key, planId)}case-drafts/`
      switch (action.do) {
        case 'draft_cases':
          return api(base, { method: 'POST', body: action.requirements ? { requirements: action.requirements } : {} })
        case 'decide':
          return api(`${base}${action.number}/review/`, {
            method: 'POST',
            body: { decision: action.decision, reason: action.reason ?? '', viewed_ms: action.viewed_ms },
          })
        case 'accept_many':
          return api(`${base}accept/`, { method: 'POST', body: { numbers: action.numbers, viewed_ms: action.viewed_ms } })
        case 'edit':
          return api(`${base}${action.number}/`, { method: 'PATCH', body: action.body })
      }
    },
    onSuccess: invalidate,
  })
}

// ---- screens (F3) ----------------------------------------------------------------------------

export type ScreenSetRow = components['schemas']['ScreenSetRow']
export type ScreenSet = components['schemas']['ScreenSet']
export type Screen = components['schemas']['Screen']
export type ScreenIdea = components['schemas']['ScreenIdea']
export type UserFlow = components['schemas']['UserFlow']

const screensUrl = (key: string) => `${project(key)}/screens/`

export const useScreenSets = (key: string) =>
  useQuery({ queryKey: keys.screenSets(key), queryFn: () => api<ScreenSetRow[]>(screensUrl(key)) })

export const useScreenSet = (key: string, id: string) =>
  useQuery({
    queryKey: keys.screenSet(key, id),
    queryFn: () => api<ScreenSet>(`${screensUrl(key)}${id}/`),
    refetchInterval: (query) => {
      const data = query.state.data
      return data && (data.job?.running || data.state === 'waiting' || data.state === 'parsing') ? BUSY_EVERY_MS : false
    },
  })

/** Upload the screenshots in order, then make them a set the AI reads. */
export function useAddScreenSet(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: async ({ title, files }: { title: string; files: File[] }) => {
      const ids: string[] = []
      for (const file of files) ids.push(await uploadFile(key, file, 'screenshot'))
      return api<ScreenSet>(screensUrl(key), { method: 'POST', body: { title, file_ids: ids } })
    },
    onSuccess: invalidate,
  })
}

export type ScreenAction =
  | { do: 'decide'; ideaId: string; decision: 'accepted' | 'rejected' | 'draft'; reason?: string }
  | { do: 'rename'; screenId: string; name: string }
  | { do: 'read' }

export function useScreenAction(key: string, id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (action: ScreenAction) => {
      const base = `${screensUrl(key)}${id}/`
      if (action.do === 'decide')
        return api<ScreenSet>(`${base}ideas/${action.ideaId}/`, {
          method: 'POST',
          body: { decision: action.decision, reason: action.reason ?? '' },
        })
      if (action.do === 'rename')
        return api<ScreenSet>(`${base}screens/${action.screenId}/`, { method: 'PATCH', body: { name: action.name } })
      return api<ScreenSet>(`${base}read/`, { method: 'POST' })
    },
    onSuccess: (data) => client.setQueryData(keys.screenSet(key, id), data),
  })
}

/** Accepted ideas, or one flow, become cases in a plan's draft. */
export function useScreensToPlan(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: { plan: string; idea_ids?: string[]; flow_id?: string }) =>
      api<{ cases: string[] }>(`${screensUrl(key)}${id}/to-plan/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

// ---- organisation & project settings (M1-19) ---------------------------------------------------

export type Invitation = {
  id: string
  email: string
  role: string
  expires_at: string
  invited_by: string
}

export type ProjectSettings = {
  stale_after_days: number
  retest_escalation_hours: [number, number]
  aging_days: { critical: number; high: number; medium: number; low: number }
  fixer_cannot_verify: boolean
  stage: 'pre_launch' | 'live'
}

export type ProjectDetail = Project & {
  settings: ProjectSettings
}

export const useInvites = (enabled = true) =>
  useQuery({
    queryKey: keys.invites(),
    queryFn: () => api<Invitation[]>('/api/invites/'),
    enabled,
  })

export function useInviteMember() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { email: string; role: string }) =>
      api<Invitation>('/api/invites/', { method: 'POST', body }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.invites() })
      void client.invalidateQueries({ queryKey: keys.members() })
    },
  })
}

export function useRevokeInvite() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (inviteId: string) => api(`/api/invites/${inviteId}/`, { method: 'DELETE' }),
    onSuccess: () => void client.invalidateQueries({ queryKey: keys.invites() }),
  })
}

export function useChangeMemberRole() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      api<Member>(`/api/members/${userId}/`, { method: 'PATCH', body: { role } }),
    onSuccess: () => void client.invalidateQueries({ queryKey: keys.members() }),
  })
}

export function useRemoveMember() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => api(`/api/members/${userId}/`, { method: 'DELETE' }),
    onSuccess: () => void client.invalidateQueries({ queryKey: keys.members() }),
  })
}

export const useProjectDetail = (key: string, enabled = true) =>
  useQuery({
    queryKey: keys.projectDetail(key),
    queryFn: () => api<ProjectDetail>(`${project(key)}/`),
    enabled: enabled && Boolean(key),
  })

export function useUpdateProject(key: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { name?: string; client_name?: string; settings?: Partial<ProjectSettings> }) =>
      api<ProjectDetail>(`${project(key)}/`, { method: 'PATCH', body }),
    onSuccess: (updated) => {
      client.setQueryData(keys.projectDetail(key), updated)
      void client.invalidateQueries({ queryKey: keys.projects() })
      void client.invalidateQueries({ queryKey: keys.summary(key) })
    },
  })
}
