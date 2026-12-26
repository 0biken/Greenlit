// The page's photographs, self-hosted because the site's security policy allows no other image
// source. AVIF first, then WebP, with one JPEG for anything older. Sources: photos/CREDITS.md.
const FILES = import.meta.glob<string>('./photos/*.{avif,webp,jpg}', {
  eager: true,
  query: '?url',
  import: 'default',
})

const PHOTOS = {
  pairing: { widths: [800, 1440, 2160], fallback: 1440, height: 720 },
  table: { widths: [640, 1200], fallback: 1200, height: 865 },
  tester: { widths: [640, 1200], fallback: 1200, height: 969 },
  devices: { widths: [640, 1200], fallback: 1200, height: 1252 },
}

type Props = {
  name: keyof typeof PHOTOS
  alt: string
  sizes: string
  className?: string
  /** The first screen's photo: fetched at once, ahead of the others. */
  priority?: boolean
}

export function Photo({ name, alt, sizes, className, priority }: Props) {
  const { widths, fallback, height } = PHOTOS[name]
  const srcSet = (ext: string) => widths.map((w) => `${FILES[`./photos/${name}-${w}.${ext}`]} ${w}w`).join(', ')
  return (
    <picture>
      <source type="image/avif" srcSet={srcSet('avif')} sizes={sizes} />
      <source type="image/webp" srcSet={srcSet('webp')} sizes={sizes} />
      <img
        className={className}
        src={FILES[`./photos/${name}-${fallback}.jpg`]}
        alt={alt}
        width={fallback}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
      />
    </picture>
  )
}
