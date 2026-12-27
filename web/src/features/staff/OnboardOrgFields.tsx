import type { ReactNode } from 'react'
import type { OnboardOrgValues } from './onboardOrg'
import { MODULE_CODES } from './staffFormat'
import { Select } from '../../design/Select'
import { Checkbox } from '../../design/Checkbox'

/** What every new organisation needs. `children` is where each dialog says who the owner is. */
export function OnboardOrgFields({
  values,
  onChange,
  children,
}: {
  values: OnboardOrgValues
  onChange: (next: OnboardOrgValues) => void
  children: ReactNode
}) {
  const set = (change: Partial<OnboardOrgValues>) => onChange({ ...values, ...change })
  const toggleFlag = (code: string) =>
    set({ flags: values.flags.includes(code) ? values.flags.filter((f) => f !== code) : [...values.flags, code] })

  return (
    <>
      <div className="staff-field">
        <label htmlFor="new-org-name">Organisation name</label>
        <input
          id="new-org-name"
          className="staff-input"
          required
          value={values.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </div>
      <div className="staff-field">
        <label htmlFor="new-org-slug">Slug (optional)</label>
        <input
          id="new-org-slug"
          className="staff-input mono"
          placeholder="auto-generated if blank"
          value={values.slug}
          onChange={(e) => set({ slug: e.target.value })}
        />
      </div>
      {children}
      <div className="staff-toolbar" style={{ marginBottom: 0 }}>
        <div className="staff-field" style={{ flex: 1 }}>
          <label htmlFor="new-org-tier">Plan tier</label>
          <Select
            id="new-org-tier"
            className="staff-select"
            value={values.planTier}
            onChange={(e) => set({ planTier: e.target.value })}
          >
            <option value="design_partner">design_partner</option>
            <option value="starter">starter</option>
            <option value="team">team</option>
            <option value="enterprise">enterprise</option>
          </Select>
        </div>
        <div className="staff-field" style={{ flex: 1 }}>
          <label htmlFor="new-org-credits">Monthly AI credits</label>
          <input
            id="new-org-credits"
            type="number"
            min={0}
            className="staff-input mono"
            value={values.aiAllowance}
            onChange={(e) => set({ aiAllowance: e.target.value })}
          />
        </div>
      </div>
      <div className="staff-field">
        <label>Enabled module flags</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {MODULE_CODES.map((code) => (
            <label key={code} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 400 }}>
              <Checkbox
                checked={values.flags.includes(code)}
                onChange={() => toggleFlag(code)}
              />
              <span className="mono">{code}</span>
            </label>
          ))}
        </div>
      </div>
    </>
  )
}
