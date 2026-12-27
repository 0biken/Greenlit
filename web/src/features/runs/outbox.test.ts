import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ApiError, setCurrentOrg } from '../../api/client'
import * as queries from '../../api/queries'
import { useOutbox, type Pending } from './outbox'

// Results recorded in a run must reach the server once, in order, and as the right person.

const PASSED: Pending = { outcome: 'passed', note: '' }
const FAILED: Pending = { outcome: 'failed', note: 'It broke' }
const offline = () => Promise.reject(new TypeError('Failed to fetch'))

let save: ReturnType<typeof vi.fn<typeof queries.saveResult>>
vi.mock('../../api/queries', async (original) => ({ ...(await original<typeof queries>()), saveResult: vi.fn() }))

const open = (user = 'ada', run = 7) => {
  const onSaved = vi.fn()
  return { onSaved, ...renderHook(() => useOutbox(user, 'HUBE', run, onSaved)) }
}
const sent = () => save.mock.calls.map(([, , id, outcome]) => `${id}:${outcome}`)

beforeEach(() => {
  localStorage.clear()
  setCurrentOrg('acme')
  save = vi.mocked(queries.saveResult)
  save.mockReset()
  save.mockResolvedValue(null)
})
afterEach(cleanup)

test('a recorded result is sent, reported and forgotten', async () => {
  const { result, onSaved } = open()
  act(() => result.current.record('r1', PASSED))
  await waitFor(() => expect(result.current.states.r1).toBe('saved'))
  expect(sent()).toEqual(['r1:passed'])
  expect(onSaved).toHaveBeenCalledWith('r1', PASSED)
  expect(result.current.pending).toEqual({})
})

test('results recorded offline survive a reload and are sent in order', async () => {
  save.mockImplementation(offline)
  const first = open()
  act(() => first.result.current.record('r1', PASSED))
  act(() => first.result.current.record('r2', FAILED))
  await waitFor(() => expect(first.result.current.waiting).toBe(2))
  first.unmount()

  save.mockReset()
  save.mockResolvedValue(null)
  const again = open()
  expect(again.result.current.pending).toEqual({ r1: PASSED, r2: FAILED })
  await waitFor(() => expect(again.result.current.pending).toEqual({}))
  expect(sent()).toEqual(['r1:passed', 'r2:failed'])
})

test("one person's unsent results are not shown to, or sent as, the next person", async () => {
  save.mockImplementation(offline)
  const ada = open('ada')
  act(() => ada.result.current.record('r1', FAILED))
  await waitFor(() => expect(ada.result.current.states.r1).toBe('waiting'))
  ada.unmount()

  save.mockReset()
  save.mockResolvedValue(null)
  const ben = open('ben')
  await act(async () => ben.result.current.retry())
  expect(ben.result.current.pending).toEqual({})
  expect(save).not.toHaveBeenCalled()
  ben.unmount()

  // Still there for the person who recorded it.
  expect(open('ada').result.current.pending).toEqual({ r1: FAILED })
})

test('a result the server refuses is dropped with its reason, and the rest still go', async () => {
  save.mockImplementation((_, __, id) =>
    id === 'r1' ? Promise.reject(new ApiError(409, { detail: 'The run is complete.' })) : Promise.resolve(null),
  )
  const { result } = open()
  act(() => {
    result.current.record('r1', PASSED)
    result.current.record('r2', PASSED)
  })
  await waitFor(() => expect(result.current.states).toEqual({ r1: 'refused', r2: 'saved' }))
  expect(result.current.refusal).toBe('The run is complete.')
  expect(result.current.pending).toEqual({})
})

test.each([401, 403, 429, 500])('a %i keeps the result for later', async (status) => {
  save.mockRejectedValue(new ApiError(status, null))
  const { result } = open()
  act(() => result.current.record('r1', PASSED))
  await waitFor(() => expect(result.current.states.r1).toBe('waiting'))
  expect(result.current.pending).toEqual({ r1: PASSED })
})

test('a change made while the first save is in flight is sent too', async () => {
  let finish = () => {}
  save.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve(null))))
  const { result } = open()
  act(() => result.current.record('r1', PASSED))
  act(() => result.current.record('r1', FAILED))
  await act(async () => finish())
  await waitFor(() => expect(result.current.pending).toEqual({}))
  expect(sent()).toEqual(['r1:passed', 'r1:failed'])
})
