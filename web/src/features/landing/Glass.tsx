import { useEffect, useId, useRef, useState } from 'react'

// Liquid glass for the top bar: a frosted layer whose curved rim bends the page behind it, like
// the edge of a lens. The bend is an SVG displacement map used as a backdrop filter, which only
// Chromium browsers draw; the others keep the frost. The map is made once per size, not per frame.

const RIM = 16 // how far in from the edge the light bends, in px
const BEND = 26 // the furthest it is moved, in px

// Each pixel's red and green say how far to look sideways and up or down for its colour.
function lens(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const map = ctx.createImageData(w, h)
  const r = h / 2
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // The bar is a pill: measure from the line that runs through its middle.
      const dx = x + 0.5 - Math.min(Math.max(x + 0.5, r), w - r)
      const dy = y + 0.5 - r
      const far = Math.hypot(dx, dy) || 1
      const edge = Math.min(1, Math.max(0, 1 - (r - far) / RIM))
      const bend = edge * edge // none in the middle, most at the rim, always looking inwards
      const i = (y * w + x) * 4
      map.data[i] = 128 - (dx / far) * bend * 127
      map.data[i + 1] = 128 - (dy / far) * bend * 127
      map.data[i + 2] = 128
      map.data[i + 3] = 255
    }
  }
  ctx.putImageData(map, 0, 0)
  return canvas.toDataURL()
}

type Lens = { w: number; h: number; map: string }

export function Glass() {
  const id = `glass${useId().replace(/[^\w-]/g, '')}`
  const box = useRef<HTMLSpanElement>(null)
  const [size, setSize] = useState<Lens>()

  useEffect(() => {
    const el = box.current
    if (!el || !('userAgentData' in navigator) || !('ResizeObserver' in window)) return
    let wait = 0
    const measure = () => {
      const w = el.offsetWidth
      const h = el.offsetHeight
      const map = w && h ? lens(w, h) : null
      setSize(map ? { w, h, map } : undefined)
    }
    const ro = new ResizeObserver(() => {
      clearTimeout(wait)
      wait = window.setTimeout(measure, 120)
    })
    ro.observe(el)
    return () => {
      clearTimeout(wait)
      ro.disconnect()
    }
  }, [])

  return (
    <span
      className="glass"
      ref={box}
      aria-hidden="true"
      style={size ? { backdropFilter: `blur(3px) url(#${id}) saturate(1.6)` } : undefined}
    >
      {size ? (
        <svg width="0" height="0">
          <filter
            id={id}
            x="0"
            y="0"
            width={size.w}
            height={size.h}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage href={size.map} x="0" y="0" width={size.w} height={size.h} preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={BEND * 2} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      ) : null}
    </span>
  )
}
