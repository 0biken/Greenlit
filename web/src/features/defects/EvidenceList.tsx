import { useEffect, useState } from 'react'
import { fileDownloadUrl } from '../../api/queries'
import type { EvidenceFile } from '../../api/records'
import { IdTag } from '../../design/IdTag'

const isImage = (mime: string) => mime.startsWith('image/')
const isVideo = (mime: string) => mime.startsWith('video/')

// Evidence files with their EV numbers, plus inline thumbnails for images and first-frame
// previews for videos. Opening one asks the file service for a short-lived link; a file that
// is still being scanned is not served yet.
export function EvidenceList({ files, empty = 'No evidence attached.' }: { files: EvidenceFile[]; empty?: string }) {
  const [problem, setProblem] = useState<string | null>(null)
  if (!files.length) return <p className="faint small">{empty}</p>

  async function open(file: EvidenceFile) {
    setProblem(null)
    // Open the tab first, inside the click, so the browser does not block it as a pop-up.
    const tab = window.open('', '_blank')
    try {
      const url = await fileDownloadUrl(file.file_id)
      ;(tab ?? window).location.assign(url)
    } catch {
      tab?.close()
      setProblem(
        file.state === 'available'
          ? `Couldn't open ${file.display_id}. Try again.`
          : `${file.display_id} is still being checked. Try again in a moment.`,
      )
    }
  }

  return (
    <div>
      <ul className="evidence-list">
        {files.map((f) => (
          <li key={f.display_id} className="evidence-item">
            <EvidencePreview file={f} onOpen={() => open(f)} />
            <div className="evidence-meta">
              <IdTag id={f.display_id} />
              <button type="button" className="link-button evidence-name" onClick={() => open(f)}>
                {f.name}
              </button>
              {f.state !== 'available' && f.state !== 'clean' ? (
                <span className="faint small">Checking…</span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {problem ? (
        <p className="field-error" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  )
}

function EvidencePreview({ file, onOpen }: { file: EvidenceFile; onOpen: () => void }) {
  const previewable = (isImage(file.mime) || isVideo(file.mime)) && (file.state === 'available' || file.state === 'clean')
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!previewable) return
    let active = true
    fileDownloadUrl(file.file_id)
      .then((url) => {
        if (active) setSrc(url)
      })
      .catch(() => {
        // Preview is best-effort; the filename button still opens or reports errors.
      })
    return () => {
      active = false
    }
  }, [file.file_id, previewable])

  if (!previewable || !src) return null

  if (isVideo(file.mime)) {
    return (
      <button type="button" className="evidence-thumb-btn" onClick={onOpen} aria-label={`Open video ${file.name}`}>
        <video className="evidence-thumb" src={`${src}#t=0.1`} preload="metadata" muted playsInline />
      </button>
    )
  }

  return (
    <button type="button" className="evidence-thumb-btn" onClick={onOpen} aria-label={`Open image ${file.name}`}>
      <img className="evidence-thumb" src={src} alt={file.name} loading="lazy" />
    </button>
  )
}
