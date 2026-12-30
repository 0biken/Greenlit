// Real screens of the product, filled with its sample data (scripts/beta-screens.mjs takes them).
// A phone gets the phone's own layout. Self-hosted: the security policy allows no other source.
const FILES = import.meta.glob<string>('./screens/*.webp', { eager: true, query: '?url', import: 'default' })

export function Screen({ name, alt }: { name: string; alt: string }) {
  const file = (size: string) => FILES[`./screens/${name}-${size}.webp`]
  return (
    <picture className="beta-screen">
      <source media="(max-width: 639.98px)" srcSet={file('phone')} width={750} height={1000} />
      <img src={file('wide')} alt={alt} width={1600} height={1000} loading="lazy" decoding="async" />
    </picture>
  )
}
