import { useEffect, useRef, useState } from 'react'

// True once the element has come into view, and stays true. Used for the few things on the
// landing page that answer the scroll (the chain's Marks ticking in); never for whole sections.
export function useReveal<T extends Element>(rootMargin = '0px 0px -15% 0px') {
  const ref = useRef<T>(null)
  // Without IntersectionObserver there is nothing to wait for: show at once.
  const [shown, setShown] = useState(() => !('IntersectionObserver' in window))

  useEffect(() => {
    const el = ref.current
    if (!el || shown) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true)
          io.disconnect()
        }
      },
      { rootMargin },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [rootMargin, shown])

  return [ref, shown] as const
}

export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
