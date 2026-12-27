// Defects: filing, triage, status, retests and deletion.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../client'
import type { DefectDetail, DefectRow, DefectWrite, Severity, TrackerStatus } from '../records'
import { keys, usePagedList, useInvalidateWork, project } from './shared'
import { uploadEvidence } from './files'

export type DefectFilters = { state?: string; severity?: string; q?: string }

const defectUrl = (key: string, id: string) => `${project(key)}/defects/${encodeURIComponent(id)}/`

export const useDefects = (key: string, filters: DefectFilters) =>
  usePagedList<DefectRow>(keys.defects(key, filters), `${project(key)}/defects/`, { filters })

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

/** Move a defect to the trash, where it can be restored for 30 days. */
export function useDeleteDefect(key: string, id: string) {
  const invalidate = useInvalidateWork()
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api(defectUrl(key, id), { method: 'DELETE' }),
    onSuccess: () => {
      // Gone, so do not ask for it again while its page is still open.
      client.removeQueries({ queryKey: keys.defect(key, id) })
      void invalidate()
    },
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
