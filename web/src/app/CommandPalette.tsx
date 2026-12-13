import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { useProjects, useSearch } from '../api/queries'
import { Dialog } from '../design/overlays'

type PaletteItem = {
  id: string
  group: string
  label: string
  hint?: string
  keywords?: string
  run: () => void
}

const PROJECT_SECTIONS = [
  { slug: '', label: 'Home' },
  { slug: '/sources', label: 'Sources' },
  { slug: '/screens', label: 'Screens' },
  { slug: '/requirements', label: 'Requirements' },
  { slug: '/plans', label: 'Plans' },
  { slug: '/runs', label: 'Runs' },
  { slug: '/bugs', label: 'Defects' },
  { slug: '/changes', label: 'Changes' },
  { slug: '/releases', label: 'Releases' },
]

export function CommandPalette({
  open,
  onOpenChange,
  onOpenShortcuts,
  onToggleTheme,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onOpenShortcuts: () => void
  onToggleTheme: () => void
}) {
  const navigate = useNavigate()
  const projects = useProjects()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const search = useSearch(open ? query : '')

  // Every way of closing goes through here, so the next open starts with an empty box. An item
  // that runs (a "Go to" link, an action) closes the palette itself and must reset it too.
  const close = useCallback(() => {
    setQuery('')
    setCursor(0)
    onOpenChange(false)
  }, [onOpenChange])

  // The shell's Ctrl+K toggles `open` directly and skips close(), so reset on every close too
  // (adjusted during render, React's pattern for resetting state when a prop changes).
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (!open) {
      setQuery('')
      setCursor(0)
    }
  }

  function handleOpenChange(next: boolean) {
    if (next) onOpenChange(true)
    else close()
  }

  const items = useMemo<PaletteItem[]>(() => {
    const go = (to: string) => () => {
      close()
      navigate(to)
    }
    const base: PaletteItem[] = [
      { id: 'nav-inbox', group: 'Go to', label: 'Inbox', hint: 'g i', run: go('/inbox') },
      { id: 'nav-projects', group: 'Go to', label: 'Projects', hint: 'g p', run: go('/projects') },
      { id: 'nav-settings', group: 'Go to', label: 'Settings', hint: 'g s', run: go('/settings') },
    ]
    for (const p of projects.data ?? []) {
      const slug = `/${p.key.toLowerCase()}`
      for (const sec of PROJECT_SECTIONS) {
        base.push({
          id: `proj-${p.key}-${sec.label}`,
          group: `${p.key} · ${p.name}`,
          label: sec.slug ? `${p.name} — ${sec.label}` : `${p.name} (Home)`,
          hint: p.key,
          keywords: `${p.key} ${p.name} ${p.client_name ?? ''} ${sec.label}`,
          run: go(`${slug}${sec.slug}`),
        })
      }
    }
    base.push(
      {
        id: 'act-theme',
        group: 'Actions',
        label: 'Switch light / dark theme',
        keywords: 'dark light theme appearance mode',
        run: () => {
          close()
          onToggleTheme()
        },
      },
      {
        id: 'act-keys',
        group: 'Actions',
        label: 'Show keyboard shortcuts',
        hint: '?',
        keywords: 'help hotkeys keys',
        run: () => {
          close()
          onOpenShortcuts()
        },
      },
    )
    return base
  }, [close, navigate, onOpenShortcuts, onToggleTheme, projects.data])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items.slice(0, 14)
    const terms = q.split(/\s+/)
    const staticMatches = items
      .filter((item) => {
        const hay = `${item.label} ${item.group} ${item.keywords ?? ''}`.toLowerCase()
        return terms.every((t) => hay.includes(t))
      })
      .slice(0, 10)
    const recordMatches: PaletteItem[] = (search.data ?? []).map((r) => ({
      id: `rec-${r.kind}-${r.project_key}-${r.display_id}`,
      group: r.project_key,
      label: `${r.display_id} — ${r.title}`,
      hint: `${r.project_key} · ${r.kind}`,
      run: () => {
        close()
        navigate(r.url)
      },
    }))
    return [...recordMatches, ...staticMatches].slice(0, 18)
  }, [close, items, navigate, query, search.data])

  const activeIndex = Math.min(cursor, Math.max(filtered.length - 1, 0))

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Jump to…"
      description="Search projects, sections, or actions."
      className="instant palette-dialog"
    >
      <div className="palette">
        <input
          className="input palette-input"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setCursor(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setCursor((c) => Math.min(c + 1, Math.max(filtered.length - 1, 0)))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setCursor((c) => Math.max(c - 1, 0))
            } else if (e.key === 'Enter' && filtered[activeIndex]) {
              e.preventDefault()
              filtered[activeIndex].run()
            }
          }}
          placeholder="Search bugs, requirements, test cases, projects, or actions…"
          aria-label="Search bugs, requirements, test cases, projects, or actions"
        />
        {filtered.length ? (
          <ul className="palette-list" role="listbox">
            {filtered.map((item, idx) => (
              <li key={item.id} role="option" aria-selected={idx === activeIndex}>
                <button
                  type="button"
                  className="palette-item"
                  data-active={idx === activeIndex || undefined}
                  onMouseEnter={() => setCursor(idx)}
                  onClick={item.run}
                >
                  <span className="palette-label">{item.label}</span>
                  {item.hint ? <span className="palette-hint mono">{item.hint}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="faint small palette-empty">No matching pages or projects.</p>
        )}
      </div>
    </Dialog>
  )
}
