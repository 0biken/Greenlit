import { useState } from 'react'

function initialsOf(nameOrEmail: string) {
  return nameOrEmail
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

/**
 * Someone's photo or an organisation's logo, or initials when there is none or it will not load
 * (links last 15 minutes). Always beside the name, so screen readers skip it.
 */
export function Avatar({
  name,
  src,
  size = 'md',
  square,
}: {
  name: string
  src?: string | null
  size?: 'sm' | 'md' | 'lg'
  /** Organisations are square, people are round. */
  square?: boolean
}) {
  // Remembers which link failed, so a fresh one is tried.
  const [failed, setFailed] = useState<string | null>(null)
  return (
    <span className={`avatar avatar-${size}${square ? ' is-square' : ''}`} aria-hidden="true">
      {src && src !== failed ? <img src={src} alt="" onError={() => setFailed(src)} /> : initialsOf(name)}
    </span>
  )
}
