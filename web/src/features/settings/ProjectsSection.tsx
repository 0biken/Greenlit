import { useState, type FormEvent } from 'react'
import {
  serverMessage,
  useDeleteProject,
  useProjectDetail,
  useProjects,
  useUpdateProject,
  type ProjectDetail,
} from '../../api/queries'
import { Button } from '../../design/Button'
import { Dialog, DialogClose } from '../../design/overlays'
import { ErrorState, SkeletonRows } from '../../design/states'
import { Select } from '../../design/Select'
import { Checkbox } from '../../design/Checkbox'

export function ProjectSettingsSection() {
  const projects = useProjects()
  const [selectedKey, setSelectedKey] = useState('')
  const activeKey = selectedKey || projects.data?.[0]?.key || ''
  const detail = useProjectDetail(activeKey, Boolean(activeKey))

  return (
    <section aria-labelledby="proj-settings-h">
      <h2 id="proj-settings-h" className="overline dash-h">
        Project settings
      </h2>
      {projects.isPending ? (
        <SkeletonRows rows={3} />
      ) : !projects.data?.length ? (
        <p className="faint">No projects in this organisation yet.</p>
      ) : (
        <>
          <div className="settings-project-picker">
            <label className="field">
              <span className="field-label">Project</span>
              <Select className="input" value={activeKey} onChange={(e) => setSelectedKey(e.target.value)}>
                {projects.data.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.key} — {p.name}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          {detail.isPending ? (
            <SkeletonRows rows={4} />
          ) : detail.isError || !detail.data ? (
            <ErrorState message="Couldn't load the project settings." onRetry={() => detail.refetch()} />
          ) : (
            <>
              <ProjectSettingsForm key={detail.data.key} project={detail.data} />
              <DeleteProject
                key={`delete-${detail.data.key}`}
                project={detail.data}
                onDeleted={() => setSelectedKey('')}
              />
            </>
          )}
        </>
      )}
    </section>
  )
}

function ProjectSettingsForm({ project }: { project: ProjectDetail }) {
  const update = useUpdateProject(project.key)
  const [saved, setSaved] = useState(false)
  const s = project.settings

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaved(false)
    const form = new FormData(e.currentTarget)
    try {
      await update.mutateAsync({
        name: String(form.get('name') ?? '').trim(),
        client_name: String(form.get('client_name') ?? '').trim(),
        settings: {
          stage: form.get('stage') === 'live' ? 'live' : 'pre_launch',
          stale_after_days: Number(form.get('stale_after_days')),
          retest_escalation_hours: [
            Number(form.get('esc_owner')),
            Number(form.get('esc_lead')),
          ],
          aging_days: {
            critical: Number(form.get('age_critical')),
            high: Number(form.get('age_high')),
            medium: Number(form.get('age_medium')),
            low: Number(form.get('age_low')),
          },
          fixer_cannot_verify: form.get('fixer_cannot_verify') === 'on',
        },
      })
      setSaved(true)
    } catch {
      // shown from update.error
    }
  }

  return (
    <form className="settings-form" onSubmit={submit}>
      <div className="settings-grid-2">
        <div className="field">
          <label className="field-label" htmlFor="ps-name">
            Project name
          </label>
          <input id="ps-name" name="name" className="input" defaultValue={project.name} required maxLength={200} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ps-client">
            Client name <span className="faint">(optional)</span>
          </label>
          <input id="ps-client" name="client_name" className="input" defaultValue={project.client_name} maxLength={200} />
        </div>
      </div>

      <div className="settings-grid-2">
        <div className="field">
          <label className="field-label" htmlFor="ps-stage">
            Project stage
          </label>
          <Select id="ps-stage" name="stage" className="input" defaultValue={s.stage}>
            <option value="pre_launch">Pre-launch</option>
            <option value="live">Live (regression cases rerun every release)</option>
          </Select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ps-stale">
            Days before a test is stale
          </label>
          <input
            id="ps-stale"
            name="stale_after_days"
            type="number"
            min={1}
            max={365}
            className="input"
            defaultValue={s.stale_after_days}
            required
          />
        </div>
      </div>

      <div className="settings-grid-2">
        <div className="field">
          <label className="field-label" htmlFor="ps-esc-owner">
            Retest escalation to owner (hours)
          </label>
          <input
            id="ps-esc-owner"
            name="esc_owner"
            type="number"
            min={1}
            max={720}
            className="input"
            defaultValue={s.retest_escalation_hours[0]}
            required
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ps-esc-lead">
            Retest escalation to QA lead (hours)
          </label>
          <input
            id="ps-esc-lead"
            name="esc_lead"
            type="number"
            min={2}
            max={720}
            className="input"
            defaultValue={s.retest_escalation_hours[1]}
            required
          />
        </div>
      </div>

      <fieldset className="settings-aging">
        <legend className="field-label">Defect aging thresholds (days)</legend>
        <div className="settings-grid-4">
          {(['critical', 'high', 'medium', 'low'] as const).map((sev) => (
            <div key={sev} className="field">
              <label className="field-hint" htmlFor={`ps-age-${sev}`}>
                {sev[0].toUpperCase() + sev.slice(1)}
              </label>
              <input
                id={`ps-age-${sev}`}
                name={`age_${sev}`}
                type="number"
                min={1}
                max={365}
                className="input"
                defaultValue={s.aging_days[sev]}
                required
              />
            </div>
          ))}
        </div>
      </fieldset>

      <label className="settings-check">
        <Checkbox name="fixer_cannot_verify" defaultChecked={s.fixer_cannot_verify} />
        <span>Enforce segregation of duties (the developer who marks a bug fixed cannot verify the retest)</span>
      </label>

      {update.isError ? (
        <p className="field-error" role="alert">
          {serverMessage(update.error) ?? "Couldn't save project settings."}
        </p>
      ) : null}

      <div className="settings-actions">
        <Button type="submit" variant="primary" disabled={update.isPending}>
          {update.isPending ? 'Saving…' : 'Save project settings'}
        </Button>
        {saved ? (
          <span className="faint small" role="status">
            Saved.
          </span>
        ) : null}
      </div>
    </form>
  )
}

/** Deleting takes the whole project, so it asks for the project's key first. */
function DeleteProject({ project, onDeleted }: { project: ProjectDetail; onDeleted: () => void }) {
  const remove = useDeleteProject()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const matches = typed.trim().toUpperCase() === project.key

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!matches) return
    remove.mutate(project.key, {
      onSuccess: () => {
        setOpen(false)
        onDeleted()
      },
    })
  }

  return (
    <div className="settings-danger">
      <p className="faint small">
        Deleting a project hides it and everything in it, and its shared report links stop working. You can restore it
        from Trash for 30 days. After that it is erased for good, signed reports included.
      </p>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete project
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) {
            remove.reset()
            setTyped('')
          }
          setOpen(o)
        }}
        title={`Delete ${project.name}?`}
        description="Everyone loses access to it now. It can be restored from Trash for 30 days, then it is erased for good."
      >
        <form className="dialog-form" onSubmit={submit}>
          <div className="field">
            <label className="field-label" htmlFor="delete-project-key">
              Type {project.key} to confirm
            </label>
            <input
              id="delete-project-key"
              className="input mono"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoFocus
            />
          </div>
          {remove.isError ? (
            <p className="field-error" role="alert">
              {serverMessage(remove.error) ?? "Couldn't delete the project. Try again."}
            </p>
          ) : null}
          <div className="dialog-actions">
            <DialogClose asChild>
              <Button variant="quiet">Cancel</Button>
            </DialogClose>
            <Button type="submit" variant="danger" disabled={!matches || remove.isPending}>
              {remove.isPending ? 'Deleting…' : 'Delete project'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
