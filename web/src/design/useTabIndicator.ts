import { useLayoutEffect, type MouseEvent, type RefObject } from 'react'
import { reducedMotion, timing } from './motion'

// The selected tab's pill slides from the tab before it, so you see where you went. The pill is
// the current tab's ::before (.tab-slide in patterns.css). Only a click or tap moves it: a link
// followed with Enter, Back, or a shortcut changes at once.

// Kept outside the component because each project page draws its own copy of the tabs.
let from: { id: string; left: number; width: number; at: number } | null = null
const STALE_MS = 1500

/** `id` names the set of tabs; `current` is the address, so the pill moves when it changes. */
export function useTabIndicator(ref: RefObject<HTMLElement | null>, id: string, current: string) {
  const selected = () => ref.current?.querySelector<HTMLElement>('.active, .is-active')

  useLayoutEffect(() => {
    const tab = selected()
    // The hidden copy of the project tabs (phone or desktop) has no size.
    if (!tab?.offsetWidth || from?.id !== id) return
    const { left, width, at } = from
    if (left === tab.offsetLeft) return
    from = null
    if (performance.now() - at > STALE_MS || reducedMotion()) return
    tab.animate(
      [
        { transform: `translateX(${left - tab.offsetLeft}px) scaleX(${width / tab.offsetWidth})` },
        { transform: 'none' },
      ],
      { ...timing('--dur-enter', '--ease-out'), pseudoElement: '::before' },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `selected` only reads the ref
  }, [id, current])

  /** Goes on the tabs' container. `detail` is 0 when a key, not a pointer, made the click. */
  return function onClickCapture(e: MouseEvent) {
    const tab = selected()
    const plain = e.detail > 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey
    from = plain && tab ? { id, left: tab.offsetLeft, width: tab.offsetWidth, at: performance.now() } : null
  }
}
