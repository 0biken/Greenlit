import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../../design/useMediaQuery'
import { REDUCED_MOTION } from './useReveal'

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2') ?? c.getContext('webgl')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

// A still drawing of the same object. It is what loads first, what stays under reduced motion
// or without WebGL, and what shows if the scene fails.
function HeroPoster() {
  const sheets = [0, 1, 2, 3]
  return (
    <svg className="landing-poster" viewBox="0 0 480 440" aria-hidden="true" focusable="false">
      <g strokeLinejoin="round">
        {sheets.map((i) => {
          const cx = 250
          const cy = 300 - i * 46
          return (
            <g key={i}>
              <path
                className="landing-poster-sheet"
                d={`M${cx - 165} ${cy} L${cx - 10} ${cy - 78} L${cx + 165} ${cy - 6} L${cx + 10} ${cy + 72} Z`}
              />
              <path className="landing-poster-line" d={`M${cx - 70} ${cy - 10} l90 -45 M${cx - 40} ${cy + 4} l64 -32 M${cx - 10} ${cy + 18} l78 -39`} />
            </g>
          )
        })}
        <ellipse className="landing-poster-ring" cx="112" cy="232" rx="26" ry="104" transform="rotate(-18 112 232)" />
        <path className="landing-poster-tick" d="M232 166 l30 22 l58 -52" />
      </g>
    </svg>
  )
}

export function HeroObject() {
  const reduced = useMediaQuery(REDUCED_MOTION)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [live, setLive] = useState(false)

  useEffect(() => {
    if (reduced || !canvas.current || !hasWebGL()) return
    let cancelled = false
    let handle: { dispose(): void } | null = null
    import('./heroScene')
      .then(({ mountHero }) => {
        if (cancelled || !canvas.current) return
        handle = mountHero(canvas.current, {
          onFirstFrame: () => !cancelled && setLive(true),
          // The scene has freed itself; the poster comes back.
          onContextLost: () => !cancelled && setLive(false),
        })
      })
      .catch(() => {
        // The poster stays (mountHero frees what it built before throwing).
      })
    return () => {
      cancelled = true
      handle?.dispose()
      setLive(false)
    }
  }, [reduced])

  return (
    <div className="landing-object" data-live={live || undefined}>
      <HeroPoster />
      {reduced ? null : <canvas ref={canvas} className="landing-canvas" aria-hidden="true" />}
    </div>
  )
}
