// Test runs and their results.
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../client'
import type { Outcome, RunDetail, RunRow } from '../records'
import type { components } from '../schema'
import { keys, usePagedList, useInvalidateWork, project } from './shared'
import { uploadEvidence } from './files'

export const useRuns = (key: string) =>
  usePagedList<RunRow>(keys.runs(key), `${project(key)}/runs/`)

export const useRun = (key: string, id: string) =>
  useQuery({
    queryKey: keys.run(key, id),
    queryFn: () => api<RunDetail>(`${project(key)}/runs/${encodeURIComponent(id)}/`),
    // The run screen keeps its own copy of what was typed; do not swap it out mid-run.
    refetchOnWindowFocus: false,
  })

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
