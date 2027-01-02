import { MODULE_CODES } from './staffFormat'

export type OnboardOrgValues = {
  name: string
  slug: string
  planTier: string
  aiAllowance: string
  flags: string[]
}

export const newOrgValues = (name = ''): OnboardOrgValues => ({
  name,
  slug: '',
  planTier: 'design_partner',
  aiAllowance: '2000',
  flags: [...MODULE_CODES],
})

/** The form's answers as the API takes them. */
export function onboardBody(values: OnboardOrgValues) {
  const allowance = Number.parseInt(values.aiAllowance, 10)
  return {
    name: values.name,
    slug: values.slug.trim() || undefined,
    plan_tier: values.planTier,
    ai_allowance: Number.isNaN(allowance) ? 2000 : allowance,
    enabled_flags: values.flags,
  }
}
