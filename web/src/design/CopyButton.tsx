import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from './Button'

const SHOWN_MS = 2000

/** Copies `text` and says whether it worked: a tick for two seconds, or what to do instead. */
export function CopyButton({
  text,
  label,
  copiedLabel = 'Copied',
  failed,
  size,
}: {
  text: string
  label: string
  copiedLabel?: string
  /** Shown if the browser refuses, such as "Couldn't copy. Select the codes and copy them." */
  failed: string
  size?: 'md' | 'sm'
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  // Counts presses, so copying again keeps the tick for its full time.
  const [presses, setPresses] = useState(0)

  useEffect(() => {
    if (state !== 'copied') return
    const timer = window.setTimeout(() => setState('idle'), SHOWN_MS)
    return () => window.clearTimeout(timer)
  }, [state, presses])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('failed')
    }
    setPresses((n) => n + 1)
  }

  const copied = state === 'copied'
  const Icon = copied ? Check : Copy
  return (
    <div className="copy">
      <Button size={size} onClick={copy}>
        <Icon size={15} aria-hidden="true" />
        {copied ? copiedLabel : label}
      </Button>
      <span className={state === 'failed' ? 'field-error' : 'sr-only'} role="status">
        {copied ? copiedLabel : state === 'failed' ? failed : ''}
      </span>
    </div>
  )
}
