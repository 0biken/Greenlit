import { useState, type FormEvent } from 'react'
import {
  useAcceptBetaApplication,
  useBetaApplications,
  useDeclineBetaApplication,
  useReopenBetaApplication,
  useResendBetaInvite,
  type BetaStatus,
  type StaffBetaApplication,
} from '../../api/staffQueries'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { Dialog } from '../../design/overlays'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { NotFound } from '../NotFound'
import { OnboardOrgFields } from './OnboardOrgFields'
import { MutationError, ReasonField, StatusBanner } from './StaffControls'
import { newOrgValues, onboardBody } from './onboardOrg'
import { useStaff } from './staffContext'
import { formatDate } from './staffFormat'

const TABS: { status: BetaStatus; label: string; empty: string }[] = [
  { status: 'waiting', label: 'Waiting', empty: 'No requests are waiting.' },
  { status: 'accepted', label: 'Accepted', empty: 'No requests accepted yet.' },
  { status: 'declined', label: 'Declined', empty: 'No requests declined.' },
]

const TEAM_LABELS: Record<StaffBetaApplication['team_type'], string> = {
  agency: 'Agency or studio',
  in_house: 'In-house team',
  other: 'Something else',
}

const REASON_HINT = "Kept permanently. Don't include names or email addresses."

type ActionKind = 'accept' | 'decline' | 'reopen' | 'resend'
type OpenAction = { kind: ActionKind; application: StaffBetaApplication }

export function StaffBetaPage() {
  const { canMutate } = useStaff()
  // The API refuses these staff too; this only keeps them off a page that cannot load.
  return canMutate('orgs') ? <BetaRequests /> : <NotFound />
}

function BetaRequests() {
  const [status, setStatus] = useState<BetaStatus>('waiting')
  const [action, setAction] = useState<OpenAction | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const requests = useBetaApplications(status)
  const counts = requests.data?.counts
  const tab = TABS.find((t) => t.status === status) ?? TABS[0]

  function start(kind: ActionKind, application: StaffBetaApplication) {
    setNotice(null)
    setAction({ kind, application })
  }

  function finish(message: string) {
    setAction(null)
    setNotice(message)
  }

  return (
    <div>
      <PageHeader
        title="Beta requests"
        subtitle="People who applied on the beta page. Accepting one sets up their organisation and emails them an invitation."
      />
      <StatusBanner message={notice} />

      <div className="staff-tabs" role="tablist" aria-label="Requests by decision">
        {TABS.map((t) => (
          <button
            key={t.status}
            type="button"
            role="tab"
            aria-selected={t.status === status}
            className={t.status === status ? 'staff-tab is-active' : 'staff-tab'}
            onClick={() => setStatus(t.status)}
          >
            {t.label}
            {counts ? ` ${counts[t.status]}` : ''}
          </button>
        ))}
      </div>

      {requests.isPending || requests.isPlaceholderData ? (
        <SkeletonRows rows={4} />
      ) : requests.isError ? (
        <ErrorState message="Couldn't load beta requests." onRetry={() => requests.refetch()} />
      ) : requests.data.results.length === 0 ? (
        <EmptyState title={tab.empty} art="clear" />
      ) : (
        <>
          <RequestTable status={status} rows={requests.data.results} onAction={start} />
          {requests.data.results.length < requests.data.counts[status] ? (
            <p className="caption" style={{ marginTop: 10 }}>
              Showing {requests.data.results.length} of {requests.data.counts[status]}.
            </p>
          ) : null}
        </>
      )}

      {action?.kind === 'accept' ? (
        <AcceptDialog application={action.application} onClose={() => setAction(null)} onDone={finish} />
      ) : null}
      {action?.kind === 'decline' ? (
        <DeclineDialog application={action.application} onClose={() => setAction(null)} onDone={finish} />
      ) : null}
      {action?.kind === 'reopen' ? (
        <ReopenDialog application={action.application} onClose={() => setAction(null)} onDone={finish} />
      ) : null}
      {action?.kind === 'resend' ? (
        <ResendDialog application={action.application} onClose={() => setAction(null)} onDone={finish} />
      ) : null}
    </div>
  )
}

function RequestTable({
  status,
  rows,
  onAction,
}: {
  status: BetaStatus
  rows: StaffBetaApplication[]
  onAction: (kind: ActionKind, application: StaffBetaApplication) => void
}) {
  return (
    <div className="staff-table-wrap">
      <table className="staff-table staff-beta-table">
        <caption className="sr-only">Beta requests: {status}</caption>
        <thead>
          <tr>
            <th>Applicant</th>
            <th>Company</th>
            <th>What they told us</th>
            <th>{status === 'waiting' ? 'Applied' : 'Decided'}</th>
            {status === 'accepted' ? <th>Organisation</th> : null}
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td data-label="Applicant">
                <strong>{row.name}</strong>
                <div className="caption">{row.email}</div>
              </td>
              <td data-label="Company">
                {row.company}
                <div className="caption">{TEAM_LABELS[row.team_type]}</div>
              </td>
              <td data-label="What they told us" className="staff-beta-note">{row.note || <span className="caption">No note</span>}</td>
              <td data-label={status === 'waiting' ? 'Applied' : 'Decided'}>
                {formatDate(status === 'waiting' ? row.created_at : row.decided_at)}
                {row.decided_by_email ? <div className="caption">{row.decided_by_email}</div> : null}
              </td>
              {status === 'accepted' ? (
                <td data-label="Organisation">
                  <OrganisationState organisation={row.organisation} />
                </td>
              ) : null}
              <td data-label="Actions">
                <div className="staff-actions-row" style={{ justifyContent: 'flex-start', marginTop: 0 }}>
                  {status === 'waiting' ? (
                    <>
                      <Button variant="primary" size="sm" onClick={() => onAction('accept', row)}>
                        Accept
                      </Button>
                      <Button variant="quiet" size="sm" onClick={() => onAction('decline', row)}>
                        Decline
                      </Button>
                    </>
                  ) : null}
                  {status === 'declined' || (status === 'accepted' && isGone(row.organisation)) ? (
                    <Button variant="quiet" size="sm" onClick={() => onAction('reopen', row)}>
                      Move back to waiting
                    </Button>
                  ) : null}
                  {status === 'accepted' && !isGone(row.organisation) && !row.organisation?.owner_joined ? (
                    <Button variant="quiet" size="sm" onClick={() => onAction('resend', row)}>
                      Send again
                    </Button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Purged, or deleted and waiting for the purge. */
const isGone = (organisation: StaffBetaApplication['organisation']) => !organisation || organisation.deleted

function OrganisationState({ organisation }: { organisation: StaffBetaApplication['organisation'] }) {
  if (!organisation || isGone(organisation)) return <span className="chip chip-fail">Organisation deleted</span>
  return (
    <>
      <span className={organisation.owner_joined ? 'chip chip-pass' : 'chip chip-open'}>
        {organisation.owner_joined ? 'Owner joined' : 'Waiting for owner'}
      </span>
      <div className="mono caption">/{organisation.slug}</div>
    </>
  )
}

type DecisionProps = {
  application: StaffBetaApplication
  onClose: () => void
  onDone: (message: string) => void
}

function AcceptDialog({ application, onClose, onDone }: DecisionProps) {
  const accept = useAcceptBetaApplication(application.id)
  const [values, setValues] = useState(() => newOrgValues(application.company))
  const [reason, setReason] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    accept.mutate(
      { ...onboardBody(values), reason },
      {
        onSuccess: (accepted) =>
          onDone(
            `${accepted.organisation?.name ?? values.name} is set up and the invitation is on its way to ${application.email}. If it doesn't arrive, send it again from Accepted.`,
          ),
      },
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={`Accept ${application.company}`} size="md">
      <form className="staff-form" onSubmit={submit}>
        <MutationError error={accept.error} />
        <OnboardOrgFields values={values} onChange={setValues}>
          <div className="staff-field">
            <span className="caption">The owner invitation goes to</span>
            <span className="staff-beta-email">{application.email}</span>
          </div>
        </OnboardOrgFields>
        <ReasonField id="beta-accept-reason" value={reason} onChange={setReason} hint={REASON_HINT} />
        <div className="staff-actions-row">
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={accept.isPending}>
            {accept.isPending ? 'Creating…' : 'Create and send invitation'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function DeclineDialog({ application, onClose, onDone }: DecisionProps) {
  const decline = useDeclineBetaApplication(application.id)
  return (
    <ReasonDialog
      title={`Decline ${application.company}`}
      text="Nothing is sent to the applicant. You can move the request back to waiting later."
      confirm="Decline request"
      mutation={decline}
      onClose={onClose}
      onDone={() => onDone(`The request from ${application.company} is declined.`)}
    />
  )
}

function ReopenDialog({ application, onClose, onDone }: DecisionProps) {
  const reopen = useReopenBetaApplication(application.id)
  return (
    <ReasonDialog
      title={`Reconsider ${application.company}`}
      text="The request goes back to Waiting, and can be accepted or declined again."
      confirm="Move back to waiting"
      mutation={reopen}
      onClose={onClose}
      onDone={() => onDone(`The request from ${application.company} is waiting again.`)}
    />
  )
}

function ResendDialog({ application, onClose, onDone }: DecisionProps) {
  const resend = useResendBetaInvite(application.id)
  return (
    <ReasonDialog
      title={`Send the invitation to ${application.company} again`}
      text={`A new link goes to ${application.email}, and the earlier one stops working.`}
      confirm="Send again"
      mutation={resend}
      onClose={onClose}
      onDone={() => onDone(`A new invitation is on its way to ${application.email}.`)}
    />
  )
}

type ReasonMutation = {
  error: unknown
  isPending: boolean
  mutate: (body: { reason: string }, options: { onSuccess: () => void }) => void
}

function ReasonDialog({
  title,
  text,
  confirm,
  mutation,
  onClose,
  onDone,
}: {
  title: string
  text: string
  confirm: string
  mutation: ReasonMutation
  onClose: () => void
  onDone: () => void
}) {
  const [reason, setReason] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    mutation.mutate({ reason }, { onSuccess: onDone })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={title} description={text}>
      <form className="staff-form" onSubmit={submit}>
        <MutationError error={mutation.error} />
        <ReasonField id="beta-reason" value={reason} onChange={setReason} hint={REASON_HINT} />
        <div className="staff-actions-row">
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : confirm}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
