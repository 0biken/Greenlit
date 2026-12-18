import { useState } from 'react'
import { AUTH_BASE, ensureCsrf } from '../../api/client'
import { Button } from '../../design/Button'

// Google's "G" in its own colours, as its brand guidelines require on a sign-in button.
function GoogleMark() {
  return (
    <svg className="google-mark" width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  )
}

// allauth's headless provider flow is a browser redirect, not a fetch: the page posts a form to
// the API, the API sends the browser to Google, Google returns to the API's callback, and the API
// then sends the browser on to `callback_url` (or to /sign-in?error=social if it failed).
export function GoogleButton({ next = '/', label = 'Continue with Google' }: { next?: string; label?: string }) {
  const [busy, setBusy] = useState(false)

  async function start() {
    setBusy(true)
    try {
      await ensureCsrf()
    } catch {
      // The form post below fails the same way and lands on the error notice.
    }
    const token = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1]
    const form = document.createElement('form')
    form.method = 'POST'
    form.action = `${AUTH_BASE}/auth/provider/redirect`
    const fields: Record<string, string> = {
      provider: 'google',
      process: 'login',
      callback_url: `${window.location.origin}${next}`,
      csrfmiddlewaretoken: token ? decodeURIComponent(token) : '',
    }
    for (const [name, value] of Object.entries(fields)) {
      const input = document.createElement('input')
      input.type = 'hidden'
      input.name = name
      input.value = value
      form.appendChild(input)
    }
    document.body.appendChild(form)
    form.submit()
  }

  return (
    <Button type="button" variant="secondary" className="google-btn" onClick={start} disabled={busy}>
      <GoogleMark />
      {busy ? 'Opening Google…' : label}
    </Button>
  )
}

export function OrDivider() {
  return (
    <div className="auth-or" role="separator">
      <span>or</span>
    </div>
  )
}
