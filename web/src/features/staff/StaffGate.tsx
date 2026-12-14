import { createContext, useContext, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useMe, type Me } from '../../api/queries'
import { ErrorState } from '../../design/states'
import { useSession } from '../auth/session'
import { NotFound } from '../NotFound'

type StaffContextValue = {
  me: Me
  hasRole: (role: 'superadmin' | 'ops' | 'billing' | 'readonly') => boolean
  canMutate: (area: 'orgs' | 'ai' | 'flags' | 'jobs' | 'users' | 'billing') => boolean
}

const StaffContext = createContext<StaffContextValue | null>(null)

export function useStaff() {
  const ctx = useContext(StaffContext)
  if (!ctx) throw new Error('useStaff outside StaffGate')
  return ctx
}

export function StaffGate({ children }: { children: ReactNode }) {
  const location = useLocation()
  const session = useSession()
  const signedIn = session.data?.authenticated === true
  const me = useMe(signedIn)
  const here = location.pathname + location.search

  if (session.isPending) return <div className="splash" aria-busy="true" aria-label="Loading Admin Portal" />
  if (!signedIn) {
    if (session.data?.pending === 'mfa_authenticate') {
      return <Navigate to={`/two-step?next=${encodeURIComponent(here)}`} replace />
    }
    return <Navigate to={`/sign-in?next=${encodeURIComponent(here)}`} replace />
  }
  if (me.isPending) return <div className="splash" aria-busy="true" aria-label="Loading Admin Portal" />
  if (me.isError || !me.data) {
    return <ErrorState message="Couldn't load your operator profile." onRetry={() => me.refetch()} />
  }
  if (!me.data.is_staff) return <NotFound />
  if (me.data.needs_staff_mfa) {
    return <Navigate to={`/two-step/setup?next=${encodeURIComponent(here)}`} replace />
  }

  const roles = new Set(me.data.staff_roles ?? [])
  const hasRole = (role: 'superadmin' | 'ops' | 'billing' | 'readonly') =>
    roles.has('superadmin') || roles.has(role)
  const canMutate = (area: 'orgs' | 'ai' | 'flags' | 'jobs' | 'users' | 'billing') => {
    if (roles.has('superadmin')) return true
    if (area === 'billing') return roles.has('billing')
    if (area === 'ai') return roles.has('ops') || roles.has('billing')
    return roles.has('ops')
  }

  return <StaffContext.Provider value={{ me: me.data, hasRole, canMutate }}>{children}</StaffContext.Provider>
}
