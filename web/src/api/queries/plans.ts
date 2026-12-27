// Plans, versions, cases, and cases drafted by AI.
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../client'
import type { CaseDetail, CaseDraftsDetail, CaseEdit, CaseWrite, PlanDetail, PlanDiff, PlanRow, PlanVersionDetail } from '../records'
import { keys, BUSY_EVERY_MS, useInvalidateWork, project } from './shared'

const planUrl = (key: string, id: string | number) => `${project(key)}/plans/${encodeURIComponent(id)}/`

export const usePlans = (key: string, enabled = true) =>
  useQuery({ queryKey: keys.plans(key), queryFn: () => api<PlanRow[]>(`${project(key)}/plans/`), enabled })

export const usePlan = (key: string, id: string) =>
  useQuery({ queryKey: keys.plan(key, id), queryFn: () => api<PlanDetail>(planUrl(key, id)) })

export const usePlanVersion = (key: string, id: string, version: string, enabled = true) =>
  useQuery({
    queryKey: keys.planVersion(key, id, version),
    queryFn: () => api<PlanVersionDetail>(`${planUrl(key, id)}versions/${encodeURIComponent(version)}/`),
    enabled,
  })

export const usePlanDiff = (key: string, id: string, from: string, to: string, unchanged: boolean) =>
  useQuery({
    queryKey: [...keys.planDiff(key, id, from, to), unchanged],
    queryFn: () => {
      const query = new URLSearchParams({ from, to, ...(unchanged ? { unchanged: '1' } : {}) })
      return api<PlanDiff>(`${planUrl(key, id)}diff/?${query}`)
    },
    enabled: Boolean(from && to),
  })

export const useCase = (key: string, id: string) =>
  useQuery({
    queryKey: keys.testCase(key, id),
    queryFn: () => api<CaseDetail>(`${project(key)}/cases/${encodeURIComponent(id)}/`),
  })

export function useCreatePlan(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: { title: string; scope?: string }) =>
      api<PlanDetail>(`${project(key)}/plans/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

/** Open, discard, submit, approve and roll back: each answers with the plan as it now is. */
export function usePlanAction(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (action: PlanAction) => {
      const base = planUrl(key, id)
      switch (action.do) {
        case 'open':
          return api<PlanDetail>(`${base}draft/`, { method: 'POST' })
        case 'discard':
          return api<PlanDetail>(`${base}draft/`, { method: 'DELETE' })
        case 'submit':
          return api<PlanDetail>(`${base}draft/submit/`, { method: 'POST' })
        case 'approve':
          return api<PlanDetail>(`${base}draft/approve/`, { method: 'POST', body: { major: action.major } })
        case 'roll_back':
          return api<PlanDetail>(`${base}versions/${encodeURIComponent(action.version)}/roll-back/`, {
            method: 'POST',
          })
      }
    },
    onSuccess: invalidate,
  })
}

export type PlanAction =
  | { do: 'open' | 'discard' | 'submit' }
  | { do: 'approve'; major: boolean }
  | { do: 'roll_back'; version: string }

/** Add, edit, move or remove a case in the plan's draft. Each answers with the whole draft. */
export function useDraftCase(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (change: DraftChange) => {
      const base = `${planUrl(key, id)}draft/cases/`
      if (change.do === 'add') return api<PlanVersionDetail>(base, { method: 'POST', body: change.body })
      if (change.do === 'remove') return api<PlanVersionDetail>(`${base}${change.case}/`, { method: 'DELETE' })
      return api<PlanVersionDetail>(`${base}${change.case}/`, { method: 'PATCH', body: change.body })
    },
    onSuccess: invalidate,
  })
}

export type DraftChange =
  | { do: 'add'; body: CaseWrite }
  | { do: 'edit'; case: number; body: CaseEdit }
  | { do: 'remove'; case: number }

export const useCaseDrafts = (key: string, planId: string) =>
  useQuery({
    queryKey: keys.caseDrafts(key, planId),
    queryFn: () => api<CaseDraftsDetail>(`${planUrl(key, planId)}case-drafts/`),
    refetchInterval: (query) => (query.state.data?.job?.running ? BUSY_EVERY_MS : false),
  })

export type CaseReviewAction =
  | { do: 'draft_cases'; requirements?: number[] }
  | { do: 'decide'; number: number; decision: 'accepted' | 'rejected'; reason?: string; viewed_ms?: number }
  | { do: 'accept_many'; numbers: number[]; viewed_ms?: number }
  | { do: 'edit'; number: number; body: CaseEdit }

/** Everything the case review screen does to one plan's drafted cases. */
export function useCaseReview(key: string, planId: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (action: CaseReviewAction) => {
      const base = `${planUrl(key, planId)}case-drafts/`
      switch (action.do) {
        case 'draft_cases':
          return api(base, { method: 'POST', body: action.requirements ? { requirements: action.requirements } : {} })
        case 'decide':
          return api(`${base}${action.number}/review/`, {
            method: 'POST',
            body: { decision: action.decision, reason: action.reason ?? '', viewed_ms: action.viewed_ms },
          })
        case 'accept_many':
          return api(`${base}accept/`, { method: 'POST', body: { numbers: action.numbers, viewed_ms: action.viewed_ms } })
        case 'edit':
          return api(`${base}${action.number}/`, { method: 'PATCH', body: action.body })
      }
    },
    onSuccess: invalidate,
  })
}
