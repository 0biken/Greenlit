import { useEffect, useState } from 'react'

// The list entrance (patterns.css, .list-enter) plays when a list page opens and its rows first
// arrive. The class goes on in the same render as the rows, so they never flash in unstyled, and
// comes off once the cascade has finished (8 rows x 30 ms + 200 ms, about 410 ms; 600 ms to be
// safe). After that, rows that a refetch, filter or search adds simply appear, and keyboard
// moves (j/k) never animate. The CSS animates transform and opacity only, and is off under
// prefers-reduced-motion.
const ENTRANCE_MS = 600

// A page reached by keyboard (g i, g p, the palette's Enter, Enter on a focused link) opens with
// no entrance: nothing animates in answer to a key. The last input wins, so a click or tap after
// typing still staggers, and a cold load with no input yet staggers too. Capture phase, so a
// handler that stops propagation cannot hide the input from us.
let lastInput: 'none' | 'keyboard' | 'pointer' = 'none'
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => (lastInput = 'keyboard'), { capture: true, passive: true })
  window.addEventListener('pointerdown', () => (lastInput = 'pointer'), { capture: true, passive: true })
}

/** Whether the last thing the person did was press a key: nothing moves in answer to one. */
export const lastInputWasKeyboard = () => lastInput === 'keyboard'

/** Returns 'list-enter' while a pointer- or load-opened list's first rows arrive, otherwise ''. */
export function useListEnter(ready: boolean): string {
  const [phase, setPhase] = useState<'waiting' | 'entering' | 'done'>(() => (lastInput === 'keyboard' ? 'done' : 'waiting'))
  if (ready && phase === 'waiting') setPhase('entering')
  useEffect(() => {
    if (phase !== 'entering') return
    const timer = window.setTimeout(() => setPhase('done'), ENTRANCE_MS)
    return () => window.clearTimeout(timer)
  }, [phase])
  return phase === 'entering' ? 'list-enter' : ''
}
