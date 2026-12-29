import { Moon, Sun } from 'lucide-react'
import { useEffect, useState, type MouseEvent } from 'react'
import { applyTheme, storeTheme } from '../../app/theme'
import { settle, sweep } from './symbiote'

// Light or dark for the public pages; the app reads the same choice. A click lets the new theme
// spread from the button, and a second click turns it back midway. From the keyboard it is instant.
export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')

  useEffect(() => settle, [])

  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    const next = !dark
    setDark(next)
    storeTheme(next ? 'dark' : 'light')
    const byKeyboard = event.detail === 0
    sweep(event.currentTarget, next, { instant: byKeyboard, apply: (on) => applyTheme(on ? 'dark' : 'light') })
  }

  return (
    <button type="button" className="theme-toggle" aria-label="Dark theme" aria-pressed={dark} onClick={toggle}>
      <Sun size={18} aria-hidden="true" />
      <Moon size={18} aria-hidden="true" />
    </button>
  )
}
