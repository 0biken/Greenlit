import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useAllRequirements, useDefects } from '.'

// Lists come a page at a time, and nothing may be left out without saying so.

const ROWS = Array.from({ length: 1130 }, (_, n) => ({ id: `row-${n}` }))
let asked: string[] = []

beforeEach(() => {
  asked = []
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    const query = new URL(url, 'https://greenlit.test').searchParams
    const offset = Number(query.get('offset') ?? 0)
    return new Response(JSON.stringify(ROWS.slice(offset, offset + Number(query.get('limit')))), {
      headers: { 'X-Total-Count': String(ROWS.length) },
    })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('a list shows one page, says how many there are, and adds the next page on request', async () => {
  const { result } = renderHook(() => useDefects('HUBE', { state: 'open', q: '' }), { wrapper: stable() })
  await waitFor(() => expect(result.current.data?.rows).toHaveLength(100))
  expect(result.current.data?.total).toBe(1130)
  expect(result.current.hasNextPage).toBe(true)
  await act(async () => void (await result.current.fetchNextPage()))
  await waitFor(() => expect(result.current.data?.rows).toHaveLength(200))
  expect(new Set(result.current.data?.rows.map((r) => r.id)).size).toBe(200)
  expect(asked).toEqual([
    '/api/projects/HUBE/defects/?state=open&limit=100',
    '/api/projects/HUBE/defects/?state=open&limit=100&offset=100',
  ])
})

test('the requirement picker loads every requirement', async () => {
  const { result } = renderHook(() => useAllRequirements('HUBE'), { wrapper: stable() })
  await waitFor(() => expect(result.current.data).toHaveLength(1130))
  expect(asked).toHaveLength(3)
})

/** One client for the whole test: a new one on each render would forget what was loaded. */
function stable() {
  const client = new QueryClient()
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
