// The signed-in person, search, and the progress of a job.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../client'
import type { components } from '../schema'
import { keys } from './shared'

export type Me = components['schemas']['Me']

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

export type SearchResult = components['schemas']['SearchResult']

export const useSearch = (q: string) => {
  const trimmed = q.trim()
  return useQuery({
    queryKey: keys.search(trimmed),
    queryFn: () => api<SearchResult[]>(`/api/search/?q=${encodeURIComponent(trimmed)}`),
    enabled: trimmed.length >= 2,
    staleTime: 15_000,
  })
}

export const useJobProgress = (id: string | null) =>
  useQuery({
    queryKey: keys.job(id ?? ''),
    queryFn: () => api<components['schemas']['Job']>(`/api/jobs/${encodeURIComponent(id!)}/`),
    enabled: Boolean(id),
    refetchInterval: (query) =>
      (query.state.data?.state === 'queued' || query.state.data?.state === 'running' ? 1500 : false),
  })
