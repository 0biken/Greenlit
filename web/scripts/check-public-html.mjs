// What people and crawlers without JavaScript get from the build: `node scripts/check-public-html.mjs`
// after `pnpm build`. The list of pages is written out here, not imported, so that losing one fails.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(web, 'dist')
const SITE = 'https://greenlit.karmagroups.tech'
const PAGES = ['beta', 'privacy', 'terms', 'security', 'cookies']

const problems = []
const check = (ok, message) => ok || problems.push(message)
const read = (file) => {
  const full = path.join(dist, file)
  check(existsSync(full), `${file}: missing from the build`)
  return existsSync(full) ? readFileSync(full, 'utf8') : ''
}
const first = (html, pattern) => html.match(pattern)?.[1]
const meta = (html, name) => first(html, new RegExp(`<meta (?:name|property)="${name}" content="([^"]+)"`))

const titles = new Set()
const descriptions = new Set()
for (const name of ['index', ...PAGES]) {
  const html = read(`${name}.html`)
  if (!html) continue
  const title = first(html, /<title>([^<]+)<\/title>/)
  const description = meta(html, 'description')
  const canonical = first(html, /<link rel="canonical" href="([^"]+)"/)
  check(title && title !== 'Greenlit', `${name}.html: no title of its own`)
  check(description?.length >= 50 && description.length <= 160, `${name}.html: description must be 50 to 160 characters`)
  check(html.split('<title>').length === 2, `${name}.html: must have exactly one title`)
  titles.add(title)
  descriptions.add(description)
  for (const [tag, value] of [['og:title', title], ['og:description', description], ['og:image', `${SITE}/og.png`]]) {
    check(meta(html, tag) === value, `${name}.html: ${tag} is ${meta(html, tag)}`)
  }
  check(meta(html, 'twitter:card') === 'summary_large_image', `${name}.html: no large preview card`)
  check(/<noscript>[\s\S]*<h1>[\s\S]*<\/noscript>/.test(html), `${name}.html: nothing to read without JavaScript`)
  check(/<script type="module"[^>]* src="\/assets\//.test(html), `${name}.html: does not load the app`)
  // index.html answers for every page of the app too, so it must not claim to be the home page.
  const address = name === 'index' ? undefined : `${SITE}/${name}`
  check(canonical === address, `${name}.html: canonical address is ${canonical}`)
  check(meta(html, 'og:url') === address, `${name}.html: og:url is ${meta(html, 'og:url')}`)
}
check(titles.size === PAGES.length + 1, 'two pages share a title')
check(descriptions.size === PAGES.length + 1, 'two pages share a description')

const data = first(read('index.html'), /<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
const about = data ? JSON.parse(data) : {}
check(about['@type'] === 'SoftwareApplication' && about.publisher?.name === 'Karma Groups', 'index.html: no structured data')
for (const claim of ['offers', 'aggregateRating', 'review']) check(!(claim in about), `structured data claims ${claim}`)

const sitemap = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
check(sitemap.join() === [`${SITE}/`, ...PAGES.map((p) => `${SITE}/${p}`)].join(), `sitemap.xml lists ${sitemap}`)

const robots = read('robots.txt').replaceAll('\r', '') // a Windows checkout ends lines with both
for (const area of ['/staff', '/admin', '/api']) check(robots.includes(`Disallow: ${area}\n`), `robots.txt allows ${area}`)
// A crawler told to stay out never sees "noindex", and can still list the address itself.
for (const area of ['/shared', '/invite']) check(!robots.includes(area), `robots.txt hides the noindex on ${area}`)
check(robots.includes(`Sitemap: ${SITE}/sitemap.xml`), 'robots.txt does not name the sitemap')

const og = path.join(dist, 'og.png')
check(existsSync(og), 'og.png: missing from the build')
if (existsSync(og)) {
  const png = readFileSync(og)
  check(png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630, 'og.png is not 1200 x 630')
  check(png.length < 600_000, 'og.png is over 600 kB')
}

const vercel = JSON.parse(readFileSync(path.join(web, 'vercel.json'), 'utf8'))
const sources = vercel.rewrites.map((r) => r.source)
for (const page of PAGES) {
  const at = vercel.rewrites.findIndex((r) => r.source === `/${page}` && r.destination === `/${page}.html`)
  check(at >= 0 && at < sources.indexOf('/(.*)'), `vercel.json does not serve /${page} from its own file`)
}
for (const area of ['/shared/(.*)', '/invite/(.*)']) {
  const rule = vercel.headers.find((h) => h.source === area)
  check(rule?.headers.some((h) => h.key === 'X-Robots-Tag' && h.value === 'noindex'), `${area} can be listed by search engines`)
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log('Public pages: titles, descriptions, previews, sitemap and robots.txt are in place.')
