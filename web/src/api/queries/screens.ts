// Screens: screenshot sets, ideas and flows (F3).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../client'
import type { components } from '../schema'
import { keys, BUSY_EVERY_MS, useInvalidateWork, project } from './shared'
import { uploadFile } from './files'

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
