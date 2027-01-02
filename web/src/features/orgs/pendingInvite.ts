// Creating an account means leaving to confirm the address, so the invitation is remembered in
// this browser and picked up again afterwards. The server still checks who it was sent to.

const KEY = 'greenlit.invite'
const PATH = /^\/invite\/[\w-]+$/

export function rememberInvite(path: string) {
  if (!PATH.test(path)) return
  try {
    localStorage.setItem(KEY, path)
  } catch {
    // Storage can be blocked; the person opens the emailed link again instead.
  }
}

export function pendingInvite() {
  try {
    const path = localStorage.getItem(KEY)
    return path && PATH.test(path) ? path : null
  } catch {
    return null
  }
}

export function forgetInvite() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing was stored.
  }
}
