import { useState, type FormEvent } from 'react'
import { useStaffOrgFlags, useStaffOrgs, useUpdateStaffOrgFlags, type StaffOrgFlags } from '../../api/staffQueries'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { MutationError, ReasonField } from './StaffControls'
import { useStaff } from './staffContext'
import { FLAG_NAMES, MODULE_CODES } from './staffFormat'
import { Select } from '../../design/Select'

export function StaffFlagsPage() {
  const { canMutate } = useStaff()
  const orgs = useStaffOrgs()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const effectiveId = selectedId ?? orgs.data?.[0]?.id ?? null

  return (
    <div>
      <PageHeader
        title="Features"
        subtitle="Turn parts of Greenlit on or off for one organisation."
      />

      {orgs.isPending ? (
        <SkeletonRows rows={3} />
      ) : orgs.isError ? (
        <ErrorState message="Couldn't load organisations." onRetry={() => orgs.refetch()} />
      ) : orgs.data.length === 0 ? (
        <EmptyState title="No organisations available." art="waiting" />
      ) : (
        <>
          <div className="staff-toolbar">
            <label htmlFor="flags-org-select" className="overline">
              Organisation
            </label>
            <Select
              id="flags-org-select"
              className="staff-select"
              value={effectiveId ?? ''}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {orgs.data.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} (/{o.slug})
                </option>
              ))}
            </Select>
          </div>

          {effectiveId ? <OrgFlagsLoader key={effectiveId} orgId={effectiveId} canEdit={canMutate('flags')} /> : null}
        </>
      )}
    </div>
  )
}

function OrgFlagsLoader({ orgId, canEdit }: { orgId: string; canEdit: boolean }) {
  const flags = useStaffOrgFlags(orgId)
  if (flags.isPending) return <SkeletonRows rows={3} />
  if (flags.isError || !flags.data) {
    return <ErrorState message="Couldn't load this organisation's features." onRetry={() => flags.refetch()} />
  }
  return (
    <OrgFlagsEditor
      key={`${flags.data.org_id}-${JSON.stringify(flags.data.overrides)}`}
      data={flags.data}
      canEdit={canEdit}
    />
  )
}

function initialDraft(overrides: Record<string, boolean>): Record<string, boolean | null> {
  const out: Record<string, boolean | null> = {}
  for (const code of MODULE_CODES) {
    out[code] = code in overrides ? overrides[code] : null
  }
  return out
}

function OrgFlagsEditor({ data, canEdit }: { data: StaffOrgFlags; canEdit: boolean }) {
  const update = useUpdateStaffOrgFlags(data.org_id)
  const [draft, setDraft] = useState<Record<string, boolean | null>>(() => initialDraft(data.overrides))
  const [reason, setReason] = useState('')

  const defaults = new Set(data.deployment_defaults)

  function submit(e: FormEvent) {
    e.preventDefault()
    update.mutate({ overrides: draft, reason }, { onSuccess: () => setReason('') })
  }

  return (
    <form className="card staff-form" onSubmit={submit}>
      <MutationError error={update.error} />
      <div className="staff-flag-grid">
        {MODULE_CODES.map((code) => {
          const val = draft[code] ?? null
          const defaultOn = defaults.has(code)
          const effectiveOn = val === null ? defaultOn : val
          return (
            <div key={code} className="staff-flag-item">
              <div>
                <div className="staff-flag-name">
                  {FLAG_NAMES[code]} <span className="mono caption">{code}</span>
                </div>
                <div className="caption">
                  {effectiveOn ? 'On' : 'Off'} now · default is {defaultOn ? 'on' : 'off'}
                </div>
              </div>
              <Select
                aria-label={FLAG_NAMES[code]}
                className="staff-select"
                disabled={!canEdit}
                value={val === null ? 'default' : val ? 'on' : 'off'}
                onChange={(e) => {
                  const raw = e.target.value
                  setDraft((prev) => ({
                    ...prev,
                    [code]: raw === 'default' ? null : raw === 'on',
                  }))
                }}
              >
                <option value="default">Use the default</option>
                <option value="on">Always on</option>
                <option value="off">Always off</option>
              </Select>
            </div>
          )
        })}
      </div>

      {canEdit ? (
        <>
          <ReasonField id="flags-reason" value={reason} onChange={setReason} />
          <div className="staff-actions-row">
            <Button type="submit" variant="primary" disabled={update.isPending}>
              {update.isPending ? 'Saving…' : 'Save features'}
            </Button>
          </div>
        </>
      ) : null}
    </form>
  )
}
