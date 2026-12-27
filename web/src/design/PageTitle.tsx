import { useRef, type ReactNode } from 'react'
import { usePageTitle } from './usePageTitle'

/** The page's one <h1>. It names the browser tab too. */
export function PageTitle({ className = 'page-title', children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  usePageTitle(ref)
  return (
    <h1 ref={ref} className={className}>
      {children}
    </h1>
  )
}
