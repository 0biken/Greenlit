import type { ReactNode } from 'react'
import type { OnboardOrgValues } from './onboardOrg'
import { FLAG_NAMES, MODULE_CODES, PLANS } from './staffFormat'
import { Checkbox } from '../../design/Checkbox'
import { Select } from '../../design/Select'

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
        <label htmlFor="new-org-slug">Address (optional)</label>
        <input
          id="new-org-slug"
          className="staff-input mono"
          placeholder="Made from the name if left blank"
          value={values.slug}
          onChange={(e) => set({ slug: e.target.value })}
        />
      </div>
      {children}
      <div className="staff-toolbar" style={{ marginBottom: 0 }}>
        <div className="staff-field" style={{ flex: 1 }}>
          <label htmlFor="new-org-tier">Plan</label>
          <Select
            id="new-org-tier"
            className="staff-select"
            value={values.planTier}
            onChange={(e) => set({ planTier: e.target.value })}
          >
            {Object.entries(PLANS).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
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
      <fieldset className="staff-field staff-features">
        <legend>Features to turn on</legend>
          {MODULE_CODES.map((code) => (
            <label key={code} className="staff-check">
              <Checkbox
                checked={values.flags.includes(code)}
                onChange={() => toggleFlag(code)}
              />
              <span>
                {FLAG_NAMES[code]} <span className="mono caption">{code}</span>
              </span>
            </label>
          ))}
      </fieldset>
    </>
  )
}
