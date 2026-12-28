// Members, invitations, AI usage, the trash and the export.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../client'
import type { components } from '../schema'
import { org, keys, BUSY_EVERY_MS, usePagedList } from './shared'

export type AiUsage = components['schemas']['AiUsage']

export const useAiUsage = () =>
  useQuery({ queryKey: keys.aiUsage(), queryFn: () => api<AiUsage>('/api/ai/usage/') })

export type TrashItem = components['schemas']['TrashItem']

export const useTrash = (enabled = true) =>
  usePagedList<TrashItem>(keys.trash(), '/api/trash/', { enabled })

export function useRestoreTrash() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { kind: TrashItem['kind']; id: string }) =>
      api('/api/trash/restore/', { method: 'POST', body }),
    onSuccess: () => {
      // What comes back is on lists, dashboards and the Inbox again.
      void qc.invalidateQueries({ queryKey: ['org', org()] })
    },
  })
}

export type OrgExport = components['schemas']['OrgExport']

/** The organisation's latest export. It is prepared by a job, so ask again until that is done. */
export const useOrgExport = (enabled = true) =>
  useQuery({
    queryKey: keys.orgExport(),
    queryFn: () => api<OrgExport>('/api/org/export/'),
    enabled,
    // The download link works for 15 minutes, so never offer an old one.
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.job?.running ? BUSY_EVERY_MS : 10 * 60_000),
  })

export function useStartOrgExport() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<OrgExport>('/api/org/export/', { method: 'POST' }),
    onSuccess: (started) => client.setQueryData(keys.orgExport(), started),
  })
}

export type OrgIdentity = components['schemas']['CurrentOrganisation']

/** The organisation's logo and your own photo in it. Their links last 15 minutes. */
export const useOrgIdentity = () =>
  useQuery({
    queryKey: keys.orgIdentity(),
    queryFn: () => api<OrgIdentity>('/api/org/'),
    staleTime: 10 * 60_000,
    refetchInterval: 10 * 60_000,
  })

/** Save or remove the organisation's logo, or your own photo. */
export function usePicture(which: 'logo' | 'photo') {
  const client = useQueryClient()
  const path = which === 'logo' ? '/api/org/logo/' : '/api/org/my-photo/'
  const field = which === 'logo' ? 'logo_url' : 'photo_url'

  function show(url: string | null) {
    client.setQueryData<OrgIdentity>(keys.orgIdentity(), (old) => old && { ...old, [field]: url })
    if (which === 'photo') void client.invalidateQueries({ queryKey: keys.members() })
  }

  return {
    async save(file: File) {
      const body = new FormData()
      body.append('image', file)
      const saved = await api<Record<typeof field, string>>(path, { method: 'PUT', body })
      show(saved[field])
    },
    async remove() {
      await api(path, { method: 'DELETE' })
      show(null)
    },
  }
}

export type Member = components['schemas']['Member']

export const useMembers = () => useQuery({ queryKey: keys.members(), queryFn: () => api<Member[]>('/api/members/') })

export type Invitation = {
  id: string
  email: string
  role: string
  expires_at: string
  invited_by: string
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
