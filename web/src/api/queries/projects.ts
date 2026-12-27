// Projects, their settings, dashboards and people.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../client'
import type { ProjectSummary } from '../records'
import type { components } from '../schema'
import { org, keys, project } from './shared'

export type Project = components['schemas']['Project']

export type ProjectMetrics = components['schemas']['ProjectMetrics']

export const useProjects = () => useQuery({ queryKey: keys.projects(), queryFn: () => api<Project[]>('/api/projects/') })

export const useProjectMetrics = (key: string) =>
  useQuery({
    queryKey: keys.projectMetrics(key),
    queryFn: () => api<ProjectMetrics>(`${project(key)}/metrics/`),
  })

export const useProjectSummary = (key: string) =>
  useQuery({
    queryKey: keys.summary(key),
    queryFn: () => api<ProjectSummary>(`/api/projects/${encodeURIComponent(key)}/summary/`),
  })

export type ProjectMember = components['schemas']['ProjectMember']

export const useProjectMembers = (key: string) =>
  useQuery({ queryKey: keys.projectMembers(key), queryFn: () => api<ProjectMember[]>(`${project(key)}/members/`) })

export type ProjectSettings = {
  stale_after_days: number
  retest_escalation_hours: [number, number]
  aging_days: { critical: number; high: number; medium: number; low: number }
  fixer_cannot_verify: boolean
  stage: 'pre_launch' | 'live'
}

export type ProjectDetail = Project & {
  settings: ProjectSettings
}

export const useProjectDetail = (key: string, enabled = true) =>
  useQuery({
    queryKey: keys.projectDetail(key),
    queryFn: () => api<ProjectDetail>(`${project(key)}/`),
    enabled: enabled && Boolean(key),
  })

export function useCreateProject() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { name: string; key: string; client_name?: string }) =>
      api<Project>('/api/projects/', { method: 'POST', body }),
    onSuccess: (created) => {
      // On the list at once: the project's page looks for it there.
      client.setQueryData<Project[]>(keys.projects(), (list) => list && [...list, created])
      void client.invalidateQueries({ queryKey: keys.projects() })
    },
  })
}

export function useUpdateProject(key: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { name?: string; client_name?: string; settings?: Partial<ProjectSettings> }) =>
      api<ProjectDetail>(`${project(key)}/`, { method: 'PATCH', body }),
    onSuccess: (updated) => {
      client.setQueryData(keys.projectDetail(key), updated)
      void client.invalidateQueries({ queryKey: keys.projects() })
      void client.invalidateQueries({ queryKey: keys.summary(key) })
    },
  })
}

/** Move a project, with everything in it, to the trash for 30 days. */
export function useDeleteProject() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (key: string) => api(`${project(key)}/`, { method: 'DELETE' }),
    onSuccess: (_, key) => {
      // Off the list at once, so no screen asks for it again before the list is refreshed.
      client.setQueryData<Project[]>(keys.projects(), (list) => list?.filter((p) => p.key !== key))
      client.removeQueries({ queryKey: ['org', org(), 'project', key] })
      void client.invalidateQueries({ queryKey: ['org', org()] })
    },
  })
}
