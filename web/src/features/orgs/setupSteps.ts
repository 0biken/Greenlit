// Guided setup for a new owner: their name and the organisation's, two-step verification, a first
// project, their team. An owner invited to an organisation we made starts at the second step.
// Other people who join by invitation never see it.

export const SETUP_PROJECT = '/welcome/project'
export const SETUP_TEAM = '/welcome/team'

// Which organisation is being set up, by its slug. The server does not record this, so someone
// who carries on in another browser starts from the Inbox instead.
const KEY = 'greenlit.setup'
let current: string | null = null

export function startSetup(slug: string) {
  current = slug
  try {
    localStorage.setItem(KEY, slug)
  } catch {
    // Storage can be blocked; this tab still remembers.
  }
}

export function clearSetup() {
  current = null
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing was stored.
  }
}

export function isSettingUp(slug: string) {
  try {
    return (localStorage.getItem(KEY) ?? current) === slug
  } catch {
    return current === slug
  }
}

/** A project key from its name: the initials of several words, or the start of one. */
export function suggestKey(name: string) {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter(Boolean)
  const key = words.length > 1 ? words.map((w) => w[0]).join('').slice(0, 6) : (words[0] ?? '').slice(0, 4)
  return key.length > 1 ? key : ''
}
