import { useCallback, useSyncExternalStore } from 'react'

// Live answer to a CSS media query. Reads matchMedia during render, so the first paint is
// already right (no desktop flash on a phone), and re-renders only when the answer flips.
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** Phones: dialogs become bottom sheets below this width (640 px). */
export const SHEET_QUERY = '(max-width: 639.98px)'
