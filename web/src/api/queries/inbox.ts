// The Inbox.
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../client'
import type { Inbox } from '../records'
import { keys, useInvalidateWork } from './shared'

export const useInbox = (snoozed = false) =>
  useQuery({
    queryKey: keys.inbox(snoozed),
    queryFn: () => api<Inbox>(`/api/inbox/${snoozed ? '?snoozed=1' : ''}`),
    // Keep showing the last loaded copy if a refresh fails (UX: Inbox error state).
    placeholderData: (previous) => previous,
  })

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
