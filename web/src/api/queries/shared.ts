// What every query file uses: the client, its keys, and paged lists.
import { keepPreviousData, QueryClient, useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, apiPage, getCurrentOrg } from '../client'
import type { Page } from '../client'
import type { DefectFilters } from './defects'
import type { RequirementFilters } from './requirements'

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
export const org = () => getCurrentOrg() ?? '-'

export const keys = {
  me: ['me'] as const,
  orgIdentity: () => ['org', org(), 'identity'] as const,
  aiUsage: () => ['org', org(), 'ai-usage'] as const,
  trash: () => ['org', org(), 'trash'] as const,
  orgExport: () => ['org', org(), 'export'] as const,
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
  allRequirements: (key: string) => ['org', org(), 'project', key, 'all-requirements'] as const,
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

/** While a document is being checked, read or drafted from, ask again every two seconds. */
export const BUSY_EVERY_MS = 2000

const PAGE_SIZE = 100

/**
 * A list that loads a page at a time. `data.rows` is what has been loaded so far and
 * `data.total` is how many there are; `ShowMore` fetches the next page.
 */
export function usePagedList<T>(
  queryKey: readonly unknown[],
  path: string,
  { filters = {}, enabled = true, pollWhile }: {
    filters?: Record<string, string | undefined>
    enabled?: boolean
    /** Ask again every two seconds while any loaded row matches. */
    pollWhile?: (row: T) => boolean
  } = {},
) {
  return useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => apiPage<T>(path, filterQuery(filters), pageParam, PAGE_SIZE),
    initialPageParam: 0,
    getNextPageParam: ({ rows, total, offset }: Page<T>) =>
      rows.length && offset + rows.length < total ? offset + rows.length : undefined,
    select: ({ pages }) => ({ rows: pages.flatMap((p) => p.rows), total: pages[pages.length - 1].total }),
    placeholderData: keepPreviousData,
    enabled,
    refetchInterval: (query) =>
      pollWhile && query.state.data?.pages.some((p) => p.rows.some(pollWhile)) ? BUSY_EVERY_MS : false,
  })
}

const filterQuery = (filters: Record<string, string | undefined>) =>
  new URLSearchParams(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])))

/** Every row of a list, for a picker that has to offer all of them. */
export async function everyRow<T>(path: string): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const page = await apiPage<T>(path, new URLSearchParams(), rows.length, 500)
    rows.push(...page.rows)
    if (!page.rows.length || rows.length >= page.total) return rows
  }
}

/** Everything that can change when work is done: inbox, dashboards, releases. */
export function useInvalidateWork() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: ['org', org()] })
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

export const project = (key: string) => `/api/projects/${encodeURIComponent(key)}`
