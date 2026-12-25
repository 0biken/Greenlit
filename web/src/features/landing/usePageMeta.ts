import { useEffect } from 'react'

// Title and description for a public page. The app's own title comes back when it leaves.
export function usePageMeta(title: string, description: string) {
  useEffect(() => {
    const before = document.title
    document.title = title
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const added = !meta
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'description'
      document.head.append(meta)
    }
    meta.content = description
    return () => {
      document.title = before
      if (added) meta?.remove()
    }
  }, [title, description])
}
