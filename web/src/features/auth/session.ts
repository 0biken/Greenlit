import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import { auth, setCurrentOrg } from '../../api/client'

export const sessionKey = ['session'] as const

/** allauth's view of the browser session: signed in, or which step is pending. */
export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: () => auth('/auth/session'),
    staleTime: 60_000,
    retry: false,
  })
}

/** Drop everything cached about the signed-in person and start again at sign-in. */
export function useForgetSession() {
  const client = useQueryClient()
  return () => {
    setCurrentOrg(null)
    client.clear()
    window.location.assign('/sign-in')
  }
}

export function useSignOut() {
  const forget = useForgetSession()
  return async () => {
    await auth('/auth/session', { method: 'DELETE' })
    forget()
  }
}

/** Only follow `next` to a path inside this app. */
export function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/inbox'
}

// The Django admin is served by the API, not this app (proxied in vercel.json). After sign-in it
// needs a full page load: the router would only show its own "not found" page.
const isServerPage = (next: string) => next === '/admin' || next.startsWith('/admin/')

/** Go on to `next` after signing in, leaving the app for a server page such as `/admin/`. */
export function useGoNext() {
  const navigate = useNavigate()
  return useCallback(
    (next: string) => {
      if (isServerPage(next)) {
        window.location.assign(next)
      } else {
        navigate(next, { replace: true })
      }
    },
    [navigate],
  )
}
