import { useEffect } from 'react'
import type { PublicPage } from '../../app/publicPages'

// Title and description for a public page, when someone reaches it from another page of the app.
// (Opened directly, its HTML file already has them.) The ones before come back when it leaves.
export function usePageMeta({ title, description }: PublicPage) {
  useEffect(() => {
    const before = document.title
    document.title = title
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const beforeDescription = meta?.content ?? ''
    if (meta) meta.content = description
    return () => {
      document.title = before
      if (meta) meta.content = beforeDescription
    }
  }, [title, description])
}
