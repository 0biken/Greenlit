import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../../design/useMediaQuery'
import { REDUCED_MOTION } from '../landing/useReveal'
import { hasWebGL } from '../landing/webgl'
import type { ReleaseScene } from './releaseScene'
import { StackStill } from './StackStill'
import { MISSING, TODAY } from './story'

const TAGS = ['Requirement', 'Test', 'Bug', 'Retest', 'Evidence', 'Decision']

type Props = {
  /** Told when the section is about to be seen, so the hero can put its own scene away. */
  onNear: (near: boolean) => void
}

// The pinned scene: on wide screens the release stays put and comes apart while its six lines
// scroll past. On phones and under reduced motion the lines simply stack, each with a drawing.
// The words are always on the page; the scene is loaded only when the section is close.
export function TodaySection({ onNear }: Props) {
  const wide = useMediaQuery('(min-width: 1024px)')
  const reduced = useMediaQuery(REDUCED_MOTION)
  const pinned = wide && !reduced
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const steps = useRef<(HTMLLIElement | null)[]>([])
  const tags = useRef<(HTMLSpanElement | null)[]>([])
  const [near, setNear] = useState(false)
  const [line, setLine] = useState<number>()
  const [live, setLive] = useState(false)

  useEffect(() => {
    const el = section.current
    if (!el || !pinned || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '30% 0px' })
    io.observe(el)
    return () => {
      io.disconnect()
      setNear(false)
    }
  }, [pinned])

  useEffect(() => onNear(near), [near, onNear])

  useEffect(() => {
    if (!near) return
    let cancelled = false
    let stop: (() => void) | undefined
    let scene: ReleaseScene | undefined
    let out: number[] = TAGS.map(() => 0)
    import('./storyMotion')
      .then(({ followScroll }) => {
        if (cancelled) return
        stop = followScroll({
          steps: steps.current.filter((el) => el !== null),
          onLine: setLine,
          onMove: (next) => {
            out = next
            scene?.set(out)
          },
        })
      })
      .catch(() => {
        // Without it every line stays at full strength beside the drawing.
      })
    if (hasWebGL()) {
      import('./releaseScene')
        .then(({ mountRelease }) => {
          if (cancelled || !canvas.current) return
          scene = mountRelease(canvas.current, {
            count: TAGS.length,
            missing: MISSING,
            tags: tags.current,
            onFirstFrame: () => !cancelled && setLive(true),
            onContextLost: () => {
              scene = undefined
              if (!cancelled) setLive(false)
            },
          })
          scene.set(out)
        })
        .catch(() => {
          // The drawing stays.
        })
    }
    return () => {
      cancelled = true
      stop?.()
      scene?.dispose()
      setLive(false)
      setLine(undefined)
    }
  }, [near])

  return (
    <section className="landing-section beta-today" ref={section} aria-labelledby="beta-today">
      <div className="landing-wrap">
        <h2 id="beta-today" className="landing-h2 beta-h2 beta-h2-wide">
          {TODAY.title}
        </h2>
        <div className={pinned ? 'beta-trail beta-trail-pinned' : 'beta-trail'}>
          {pinned ? (
            <div className="beta-stage" data-live={live || undefined} aria-hidden="true">
              <StackStill apart={line !== undefined} lit={line} />
              {near ? <canvas ref={canvas} className="beta-canvas" /> : null}
              {TAGS.map((tag, i) => (
                <span
                  key={tag}
                  className="beta-tag"
                  data-missing={i === MISSING || undefined}
                  ref={(el) => {
                    tags.current[i] = el
                  }}
                >
                  {i === MISSING ? `${tag}: no record` : tag}
                </span>
              ))}
            </div>
          ) : null}
          <ol className="beta-lines">
            {TODAY.lines.map(({ name, text }, i) => (
              <li
                key={name}
                ref={(el) => {
                  steps.current[i] = el
                }}
                data-waiting={(line !== undefined && i > line) || undefined}
              >
                {pinned ? null : <StackStill apart lit={i} />}
                <p>
                  <strong>{name}</strong> {text}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
