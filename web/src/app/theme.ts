import { useEffect, useState } from 'react'

export type ThemePref = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'greenlit.theme'

function readStored(): ThemePref {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // ignore storage errors
  }
  return 'system'
}

function systemTheme(): ResolvedTheme {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function resolveTheme(pref: ThemePref): ResolvedTheme {
  return pref === 'system' ? systemTheme() : pref
}

export function applyTheme(pref: ThemePref): ResolvedTheme {
  const resolved = resolveTheme(pref)
  document.documentElement.dataset.theme = resolved
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0A0A0A' : '#F9FAFB')
  return resolved
}

export function storeTheme(pref: ThemePref) {
  try {
    window.localStorage.setItem(STORAGE_KEY, pref)
  } catch {
    // ignore storage errors
  }
}

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(() => readStored())
  const [sys, setSys] = useState<ResolvedTheme>(() => systemTheme())
  const resolved: ResolvedTheme = pref === 'system' ? sys : pref

  useEffect(() => {
    applyTheme(pref)
    storeTheme(pref)
    if (pref !== 'system' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSys(applyTheme('system'))
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [pref])

  return { pref, resolved, setTheme: setPref }
}
