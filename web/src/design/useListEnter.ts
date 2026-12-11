import { useEffect, useState } from 'react'

// The list entrance (patterns.css, .list-enter) plays once: the first time a list's rows arrive.
// The class goes on in the same render as the rows, so they never flash in unstyled, and comes
// off once the cascade has finished (8 rows x 30 ms + 200 ms, about 410 ms; 600 ms to be safe).
// After that, rows that a refetch, filter or search adds simply appear, and keyboard moves
// (j/k) never animate. The CSS animates transform and opacity only, and is off under
// prefers-reduced-motion.
const ENTRANCE_MS = 600

/** Returns 'list-enter' while the first load's rows are arriving, otherwise ''. */
export function useListEnter(ready: boolean): string {
  const [phase, setPhase] = useState<'waiting' | 'entering' | 'done'>('waiting')
  if (ready && phase === 'waiting') setPhase('entering')
  useEffect(() => {
    if (phase !== 'entering') return
    const timer = window.setTimeout(() => setPhase('done'), ENTRANCE_MS)
    return () => window.clearTimeout(timer)
  }, [phase])
  return phase === 'entering' ? 'list-enter' : ''
}
