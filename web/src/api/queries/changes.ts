// Change requests (M11-09).
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../client'
import type { ChangeRequest, ChangeTask } from '../records'
import type { components } from '../schema'
import { keys, useInvalidateWork } from './shared'

const changesUrl = (key: string) => `/api/projects/${encodeURIComponent(key)}/changes/`

export const useChanges = (key: string) =>
  useQuery({ queryKey: keys.changes(key), queryFn: () => api<ChangeRequest[]>(changesUrl(key)) })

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
