// Requirements.
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../client'
import type { RequirementDetail, RequirementRow, RequirementWrite } from '../records'
import { keys, usePagedList, everyRow, useInvalidateWork, project } from './shared'

export type RequirementFilters = { q?: string; priority?: string; coverage?: string; state?: string }

export const requirementUrl = (key: string, id: string) => `${project(key)}/requirements/${encodeURIComponent(id)}/`

export const useRequirements = (key: string, filters: RequirementFilters = {}) =>
  usePagedList<RequirementRow>(keys.requirements(key, filters), `${project(key)}/requirements/`, { filters })

/** Every requirement, for linking them to a case. */
export const useAllRequirements = (key: string) =>
  useQuery({
    queryKey: keys.allRequirements(key),
    queryFn: () => everyRow<RequirementRow>(`${project(key)}/requirements/`),
  })

export const useRequirement = (key: string, id: string) =>
  useQuery({ queryKey: keys.requirement(key, id), queryFn: () => api<RequirementDetail>(requirementUrl(key, id)) })

export function useCreateRequirement(key: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: RequirementWrite) =>
      api<RequirementDetail>(`${project(key)}/requirements/`, { method: 'POST', body }),
    onSuccess: invalidate,
  })
}

export function useEditRequirement(key: string, id: string) {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: Partial<RequirementWrite>) =>
      api<RequirementDetail>(requirementUrl(key, id), { method: 'PATCH', body }),
    onSuccess: invalidate,
  })
}
