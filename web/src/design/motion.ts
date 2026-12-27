// Shared rules for motion started from code. CSS handles its own (prefers-reduced-motion blocks).

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A duration or easing token, so code and stylesheets stay in step. */
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
export const timing = (duration: string, easing: string) => {
  const value = token(duration)
  return { duration: parseFloat(value) * (value.endsWith('ms') ? 1 : 1000), easing: token(easing) }
}
