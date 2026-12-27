import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, download } from '../../api/client'
import { serverMessage, useUpdateMe } from '../../api/queries'
import { useOrg } from '../../app/Gate'
import { ROLE_WORD } from '../../app/roles'
import { Button } from '../../design/Button'
import { Dialog, DialogClose } from '../../design/overlays'
import { useForgetSession } from '../auth/session'
import { Select } from '../../design/Select'
import { PhotoPicker } from './pictures'

const COMMON_TIME_ZONES = [
  'UTC',
  'Africa/Lagos',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
]

export function ProfileSection() {
  const { me, membership } = useOrg()
  const forgetSession = useForgetSession()
  const update = useUpdateMe()
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const [name, setName] = useState(me.name)
  const [timeZone, setTimeZone] = useState(me.time_zone || 'UTC')
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function handleDeleteAccount() {
    setDeleting(true)
    setDeleteError(null)
    try {
      await api('/api/me/delete/', { method: 'POST', noOrg: true })
      forgetSession()
    } catch (err) {
      setDeleteError(serverMessage(err) ?? "Couldn't delete your account. Try again.")
      setDeleting(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    setSaved(false)
    update.mutate(
      { name: name.trim(), time_zone: timeZone.trim() },
      { onSuccess: () => setSaved(true) },
    )
  }

  return (
    <section aria-labelledby="profile-h">
      <h2 id="profile-h" className="overline dash-h">
        Your profile
      </h2>
      <form className="settings-form" onSubmit={submit}>
        <PhotoPicker />
        <dl className="settings-kv">
          <div>
            <dt className="overline">Email</dt>
            <dd className="mono">{me.email}</dd>
          </div>
          <div>
            <dt className="overline">Role in {membership.organisation.name}</dt>
            <dd>{ROLE_WORD[membership.role] ?? membership.role}</dd>
          </div>
          <div>
            <dt className="overline">Two-step verification (TOTP)</dt>
            <dd>
              {me.mfa_enabled ? (
                <span>Enabled</span>
              ) : (
                <Link to="/two-step/setup">Set up authenticator app</Link>
              )}
            </dd>
          </div>
        </dl>

        <div className="settings-grid-2">
          <div className="field">
            <label className="field-label" htmlFor="profile-name">
              Display name
            </label>
            <input
              id="profile-name"
              className="input"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setSaved(false)
              }}
              maxLength={200}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="profile-tz">
              Time zone (for 07:00 daily digest)
            </label>
            <Select
              id="profile-tz"
              className="input mono"
              value={timeZone}
              onChange={(e) => {
                setTimeZone(e.target.value)
                setSaved(false)
              }}
            >
              {Array.from(new Set([timeZone, detectedTz, ...COMMON_TIME_ZONES, ...Intl.supportedValuesOf('timeZone')])).map(
                (tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ),
              )}
            </Select>
          </div>
        </div>

        {timeZone !== detectedTz ? (
          <p className="faint small">
            Browser detected <span className="mono">{detectedTz}</span>.{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setTimeZone(detectedTz)
                setSaved(false)
              }}
            >
              Use browser time zone
            </button>
          </p>
        ) : null}

        {update.isError ? (
          <p className="field-error" role="alert">
            {serverMessage(update.error) ?? "Couldn't save your profile."}
          </p>
        ) : null}

        <div className="settings-actions">
          <Button type="submit" variant="primary" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save profile'}
          </Button>
          <Button type="button" variant="quiet" onClick={() => void download('/api/me/export/', { noOrg: true })}>
            Download my data (JSON)
          </Button>
          <Button type="button" variant="danger" onClick={() => setConfirmDelete(true)}>
            Delete account
          </Button>
          {saved ? (
            <span className="faint small" role="status">
              Saved.
            </span>
          ) : null}
        </div>
      </form>

      <Dialog
        open={confirmDelete}
        onOpenChange={(o) => {
          if (!deleting) setConfirmDelete(o)
        }}
        title="Delete your account?"
        description="Your sessions will end immediately, your memberships will be removed, and your personal details will be erased. This cannot be undone."
      >
        {deleteError ? (
          <p className="field-error" role="alert">
            {deleteError}
          </p>
        ) : null}
        <div className="dialog-actions">
          <DialogClose asChild>
            <Button variant="quiet" disabled={deleting}>
              Cancel
            </Button>
          </DialogClose>
          <Button variant="danger" disabled={deleting} onClick={() => void handleDeleteAccount()}>
            {deleting ? 'Deleting…' : 'Delete my account'}
          </Button>
        </div>
      </Dialog>
    </section>
  )
}
