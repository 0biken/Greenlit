import { createContext, useContext } from 'react'
import type { Me } from '../../api/queries'

export type StaffRole = 'superadmin' | 'ops' | 'billing' | 'readonly'
export type StaffArea = 'orgs' | 'ai' | 'flags' | 'jobs' | 'users' | 'billing'

export type StaffContextValue = {
  me: Me
  hasRole: (role: StaffRole) => boolean
  canMutate: (area: StaffArea) => boolean
}

export const StaffContext = createContext<StaffContextValue | null>(null)

export function useStaff() {
  const ctx = useContext(StaffContext)
  if (!ctx) throw new Error('useStaff outside StaffGate')
  return ctx
}
