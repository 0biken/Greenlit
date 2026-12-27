// Sending files and getting links to them.
import { ApiError, api } from '../client'
import type { components } from '../schema'

type UploadStarted = components['schemas']['UploadStarted']

/** Send one file through the file service: ask for a place, send the bytes, confirm. */
export async function uploadFile(
  projectKey: string,
  file: File,
  kind: 'evidence' | 'prd' | 'qa_report' | 'screenshot',
): Promise<string> {
  const started = await api<UploadStarted>(`/api/projects/${encodeURIComponent(projectKey)}/files/`, {
    method: 'POST',
    body: { kind, name: file.name, size: file.size },
  })
  const { method, url, fields, headers } = started.upload
  let body: BodyInit = file
  if (method === 'POST') {
    // Object storage takes a form post: its signed fields first, the file last.
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) form.append(name, value)
    form.append('file', file)
    body = form
  }
  const sent = await fetch(url, { method, headers: method === 'POST' ? undefined : headers, body })
  if (!sent.ok) throw new ApiError(sent.status, null, 'upload')
  await api(`/api/files/${started.file.id}/complete/`, { method: 'POST' })
  return started.file.id
}

export const uploadEvidence = (projectKey: string, file: File) => uploadFile(projectKey, file, 'evidence')

/** A short-lived link to a stored file. Files still being scanned are not served yet (409). */
export const fileDownloadUrl = async (fileId: string) =>
  (await api<components['schemas']['Download']>(`/api/files/${fileId}/download/`)).url
