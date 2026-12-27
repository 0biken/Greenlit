// Source documents and the review of what was drafted from them.
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../client'
import type { RequirementWrite, SourceDetail, SourceRow } from '../records'
import { keys, BUSY_EVERY_MS, usePagedList, useInvalidateWork, project } from './shared'
import { uploadFile } from './files'
import { requirementUrl } from './requirements'

const busy = (s: SourceRow) => s.state === 'waiting' || s.state === 'parsing' || Boolean(s.job?.running)

export const useSources = (key: string) =>
  usePagedList<SourceRow>(keys.sources(key), `${project(key)}/sources/`, { pollWhile: busy })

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
