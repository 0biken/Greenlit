import { useLayoutEffect, useRef, type RefObject } from 'react'
import { reducedMotion, timing } from './motion'
import { lastInputWasKeyboard } from './useListEnter'

// A row that someone snoozes, restores or removes fades out while the rows below slide up into
// its place. Call `leaving(row)` when they ask; nothing moves until the refreshed list, which only
// comes once the server has agreed, no longer has the row. Then focus goes to the next row, so
// the keyboard is never left on something that has gone.

const PIECES = '.ledger-row, .ledger-group'
// Not a dropdown: a letter or an arrow typed on one can change its value at once.
const CONTROL = 'button:not(:disabled):not(.select-trigger), a[href]'

type Leaving = { row: HTMLElement; ghost: HTMLElement; tops: Map<HTMLElement, number>; rows: HTMLElement[] }

/** `box` holds the list and its heading, stays when the list is empty, and has `.row-exit`. */
export function useRowExit(box: RefObject<HTMLElement | null>) {
  const pending = useRef<Leaving | null>(null)

  function leaving(row: HTMLElement | null | undefined) {
    const container = box.current
    if (!row || !container) {
      pending.current = null
      return
    }
    const origin = container.getBoundingClientRect()
    const pieces = [...container.querySelectorAll<HTMLElement>(PIECES)]
    const at = row.getBoundingClientRect()
    const ghost = row.cloneNode(true) as HTMLElement
    ghost.inert = true
    ghost.setAttribute('aria-hidden', 'true')
    ghost.removeAttribute('data-current')
    ghost.classList.add('row-ghost')
    ghost.style.top = `${at.top - origin.top}px`
    ghost.style.left = `${at.left - origin.left}px`
    ghost.style.width = `${at.width}px`
    pending.current = {
      row,
      ghost,
      tops: new Map(pieces.map((el) => [el, el.getBoundingClientRect().top - origin.top])),
      rows: pieces.filter((el) => el.matches('.ledger-row')),
    }
  }

  // Every render: the one where the row has gone is the one to act on.
  useLayoutEffect(() => {
    const container = box.current
    const left = pending.current
    if (!left || !container || left.row.isConnected) return
    pending.current = null

    if (!reducedMotion() && !lastInputWasKeyboard()) {
      const top = container.getBoundingClientRect().top
      for (const [el, was] of left.tops) {
        if (!el.isConnected) continue
        const moved = was - (el.getBoundingClientRect().top - top)
        if (Math.abs(moved) < 1) continue
        el.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], timing('--dur-collapse', '--ease-out'))
      }
      container.append(left.ghost)
      const fade = left.ghost.animate([{ opacity: 1 }, { opacity: 0 }], timing('--dur-fast', '--ease-out'))
      fade.onfinish = fade.oncancel = () => left.ghost.remove()
    }

    const at = left.rows.indexOf(left.row)
    const stays = (el: HTMLElement) => el.isConnected
    const neighbours = [...left.rows.slice(at + 1).filter(stays), ...left.rows.slice(0, at).filter(stays).reverse()]
    refocus(() => {
      for (const row of neighbours) {
        const target = row.matches('[tabindex]') ? row : row.querySelector<HTMLElement>(CONTROL)
        if (target) return target
      }
      const heading = container.querySelector<HTMLElement>('h1, h2') ?? container
      heading.tabIndex = -1
      return heading
    })
  })

  return leaving
}

/** Only if focus was lost with the row. A dialog that asked first hands focus back as it closes. */
function refocus(find: () => HTMLElement, tries = 12) {
  const now = document.activeElement
  if (!now || now === document.body) find().focus({ preventScroll: true })
  else if (tries && now.closest('[role="dialog"]')) window.setTimeout(() => refocus(find, tries - 1), 50)
}
