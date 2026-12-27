import { serverMessage, useOrgExport, useStartOrgExport } from '../../api/queries'
import { Button } from '../../design/Button'
import { ErrorState, SkeletonRows } from '../../design/states'

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** A copy of everything the organisation holds, prepared in the background (M9-08). */
export function ExportSection() {
  const latest = useOrgExport()
  const start = useStartOrgExport()
  const job = latest.data?.job
  const running = Boolean(job?.running)

  return (
    <section aria-labelledby="export-h">
      <h2 id="export-h" className="overline dash-h">
        Export
      </h2>
      {latest.isPending ? (
        <SkeletonRows rows={1} />
      ) : latest.isError && !latest.data ? (
        <ErrorState message="Couldn't check for an export." onRetry={() => latest.refetch()} />
      ) : (
        <div className="settings-form">
          <p>
            Every record, uploaded file and the audit log, in one ZIP file. It is prepared in the background, so you can
            leave this page.
          </p>
          <p className="faint small" role="status">
            {running
              ? job?.progress || 'Preparing the export.'
              : latest.data?.ready_at && latest.data.expires_at
                ? `Ready since ${when(latest.data.ready_at)}. Kept until ${when(latest.data.expires_at)}.`
                : ''}
          </p>
          {!running && job?.error ? (
            <p className="field-error" role="alert">
              {job.error}
            </p>
          ) : null}
          {start.isError ? (
            <p className="field-error" role="alert">
              {serverMessage(start.error) ?? "Couldn't start the export. Try again."}
            </p>
          ) : null}
          <div className="settings-actions">
            {latest.data?.url ? (
              <a className="btn btn-primary" href={latest.data.url} download>
                Download the export
              </a>
            ) : null}
            <Button disabled={running || start.isPending} onClick={() => start.mutate()}>
              {running || start.isPending ? 'Preparing…' : latest.data?.url ? 'Prepare a new one' : 'Prepare an export'}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
