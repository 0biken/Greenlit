import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

type Options = {
  steps: HTMLElement[]
  /** The line crossing the middle of the screen. */
  onLine: (i: number) => void
  /** How far each sheet has left the stack, 0 to 1. */
  onMove: (out: number[]) => void
}

// Ties the pinned section to the scroll: one sheet leaves as its line arrives. The page scrolls
// natively and CSS does the pinning; this only reads the position. Loaded with the section.
export function followScroll({ steps, onLine, onMove }: Options) {
  const box = steps[0].parentElement!
  const sheets = steps.map(() => ({ out: 0 }))
  const ctx = gsap.context(() => {
    const story = gsap.timeline({
      defaults: { ease: 'power2.inOut', duration: 1 },
      scrollTrigger: { trigger: box, start: 'top 75%', endTrigger: steps[steps.length - 1], end: 'bottom 75%', scrub: 0.5 },
      onUpdate: () => onMove(sheets.map((s) => s.out)),
    })
    sheets.forEach((sheet, i) => story.to(sheet, { out: 1 }, i))
    steps.forEach((trigger, i) =>
      ScrollTrigger.create({ trigger, start: 'top 55%', end: 'bottom 55%', onToggle: (self) => self.isActive && onLine(i) }),
    )
  })
  // Fonts and pictures above can still change the page's height.
  const ro = new ResizeObserver(() => ScrollTrigger.refresh())
  ro.observe(document.body)
  return () => {
    ro.disconnect()
    ctx.revert()
  }
}
