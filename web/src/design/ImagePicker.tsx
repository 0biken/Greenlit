import { useId, useRef, useState } from 'react'
import { Avatar } from './Avatar'
import { Button } from './Button'

const TYPES = ['image/png', 'image/jpeg', 'image/webp']
const MAX_BYTES = 5 * 1024 * 1024

/** Add, replace or remove one picture. It is saved as soon as it is chosen. */
export function ImagePicker({
  title,
  noun,
  name,
  src,
  square,
  onChoose,
  onRemove,
  explain,
}: {
  title: string
  /** Used in the buttons: "Add photo". */
  noun: 'photo' | 'logo'
  /** Whose picture it is, for the initials. */
  name: string
  src?: string | null
  square?: boolean
  onChoose: (file: File) => Promise<unknown>
  onRemove: () => Promise<unknown>
  /** The server's reason for refusing, if it gave one. */
  explain: (error: unknown) => string | undefined
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const choose = useRef<HTMLSpanElement>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [error, setError] = useState<string | null>(null)
  const word = noun === 'photo' ? 'Photo' : 'Logo'

  async function run(work: () => Promise<unknown>, said: string, failed: string) {
    setBusy(true)
    setError(null)
    setDone('')
    let worked = true
    try {
      await work()
      setDone(said)
    } catch (e) {
      worked = false
      setError(explain(e) ?? failed)
    }
    setBusy(false)
    return worked
  }

  function chosen(file: File | undefined) {
    // Cleared so the same file can be chosen again after a refusal.
    if (input.current) input.current.value = ''
    if (!file) return
    setDone('')
    if (!TYPES.includes(file.type)) return setError('Use a PNG, JPEG or WebP picture.')
    if (file.size > MAX_BYTES) return setError('This picture is over 5 MB. Choose a smaller one.')
    void run(() => onChoose(file), `${word} saved.`, "Couldn't save this picture. Try again.")
  }

  async function remove() {
    const removed = await run(onRemove, `${word} removed.`, `Couldn't remove the ${noun}. Try again.`)
    // The Remove button goes with the picture; keep the keyboard here.
    if (removed) choose.current?.querySelector('button')?.focus()
  }

  return (
    <div className="picker" role="group" aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`} aria-busy={busy}>
      <Avatar name={name} src={src} size="lg" square={square} />
      <div className="picker-body">
        <span id={`${id}-title`} className="field-label">
          {title}
        </span>
        <span id={`${id}-hint`} className="faint small">
          PNG, JPEG or WebP, up to 5 MB. We crop it to a square.
        </span>
        <div className="picker-actions">
          <span ref={choose}>
            <Button size="sm" aria-disabled={busy} onClick={() => !busy && input.current?.click()}>
              {busy ? 'Saving…' : `${src ? 'Replace' : 'Add'} ${noun}`}
            </Button>
          </span>
          {src ? (
            <Button size="sm" variant="quiet" aria-disabled={busy} onClick={() => !busy && void remove()}>
              Remove {noun}
            </Button>
          ) : null}
          <span className="faint small" role="status">
            {done}
          </span>
        </div>
        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
        <input
          ref={input}
          type="file"
          hidden
          accept={TYPES.join(',')}
          onChange={(e) => chosen(e.target.files?.[0])}
        />
      </div>
    </div>
  )
}
