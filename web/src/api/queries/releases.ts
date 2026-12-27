// Releases, their report and sign-off, PDFs and share links.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, download } from '../client'
import type { Recommendation, ReleaseDetail, ReleaseRow, ReportSection, ShareLink, ShareLinkCreated, SharedReport } from '../records'
import { keys, BUSY_EVERY_MS, useInvalidateWork, project } from './shared'

const releaseApi = (key: string, version: string) =>
  `/api/projects/${encodeURIComponent(key)}/releases/${encodeURIComponent(version)}/`

const releaseUrl = (key: string, version: string) => `${project(key)}/releases/${encodeURIComponent(version)}`

export const useReleases = (key: string) =>
  useQuery({ queryKey: keys.releases(key), queryFn: () => api<ReleaseRow[]>(`${project(key)}/releases/`) })

export const useRelease = (key: string, version: string) =>
  useQuery({
    queryKey: keys.release(key, version),
    queryFn: () => api<ReleaseDetail>(releaseApi(key, version)),
    // While the AI drafts the report, check back until the job is done.
    refetchInterval: (query) => (query.state.data?.report.job?.running ? BUSY_EVERY_MS : false),
  })

export function useCreateRelease(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: { version: string; due?: string | null }) =>
      api<ReleaseRow>(`${project(key)}/releases/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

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
