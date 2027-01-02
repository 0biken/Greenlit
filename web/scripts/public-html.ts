// Gives each public page its own HTML file in the build, with its title, description and link
// preview, because crawlers and chat apps read those without running the app. The body is the
// same app. `vercel.json` serves the files, and `check-public-html.mjs` checks the result.
import type { Plugin } from 'vite'
import { PUBLIC_PAGES, SITE, type PublicPage } from '../src/app/publicPages.ts'
import { PLAIN } from '../src/features/beta/story.ts'

const { landing, ...others } = PUBLIC_PAGES
const HEAD = '<!-- public page: head -->'
const BODY = '<!-- public page: body -->'
const IMAGE_ALT = 'Greenlit: ship with proof. Every fix retested, every release signed off.'

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Who makes Greenlit and what it is. No ratings, prices or customers: there are none to state.
const ABOUT = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Greenlit',
  url: `${SITE}/`,
  description: landing.description,
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web browser',
  publisher: { '@type': 'Organization', name: 'Karma Groups', url: 'https://karmagroups.tech' },
}

function head(page: PublicPage) {
  const tag = (kind: 'name' | 'property', name: string, content: string) =>
    `<meta ${kind}="${name}" content="${escape(content)}" />`
  const isLanding = page.path === landing.path
  const address = SITE + page.path
  return [
    `<title>${escape(page.title)}</title>`,
    tag('name', 'description', page.description),
    // index.html also answers for every page of the app, so it must not claim an address.
    ...(isLanding ? [] : [`<link rel="canonical" href="${address}" />`, tag('property', 'og:url', address)]),
    tag('property', 'og:type', 'website'),
    tag('property', 'og:site_name', 'Greenlit'),
    tag('property', 'og:title', page.title),
    tag('property', 'og:description', page.description),
    tag('property', 'og:image', `${SITE}/og.png`),
    tag('property', 'og:image:width', '1200'),
    tag('property', 'og:image:height', '630'),
    tag('property', 'og:image:alt', IMAGE_ALT),
    tag('name', 'twitter:card', 'summary_large_image'),
    ...(isLanding ? [`<script type="application/ld+json">${JSON.stringify(ABOUT).replace(/</g, '\\u003c')}</script>`] : []),
  ].join('\n    ')
}

// The beta page's whole story, so it can be read and found without running the app.
function story() {
  return PLAIN.flatMap(({ title, text }) => [
    `  <h2>${escape(title)}</h2>`,
    ...text.map((line) => `  <p>${escape(line)}</p>`),
  ])
}

function body(page: PublicPage) {
  const links = Object.values(PUBLIC_PAGES).filter((other) => other.path !== page.path)
  return [
    '<noscript>',
    `  <h1>${escape(page.title.replace(' · Greenlit', ''))}</h1>`,
    ...page.summary.map((text) => `  <p>${escape(text)}</p>`),
    ...(page.path === PUBLIC_PAGES.beta.path ? story() : []),
    '  <p>This page needs JavaScript to show everything.</p>',
    `  <ul>${links.map((p) => `<li><a href="${p.path}">${escape(p.title)}</a></li>`).join('')}</ul>`,
    '  <p>A property of <a href="https://karmagroups.tech">Karma Groups</a></p>',
    '</noscript>',
  ].join('\n    ')
}

export function publicHtml(): Plugin {
  return {
    name: 'greenlit-public-html',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(HEAD, () => head(landing)).replace(BODY, () => body(landing)),
    },
    generateBundle(_options, bundle) {
      const index = bundle['index.html']
      if (index?.type !== 'asset') return this.error('index.html is not in the build')
      const html = String(index.source)
      if (!html.includes(head(landing)) || !html.includes(body(landing))) {
        return this.error('index.html has lost the markers for its public description')
      }
      for (const [name, page] of Object.entries(others)) {
        const source = html.replace(head(landing), () => head(page)).replace(body(landing), () => body(page))
        this.emitFile({ type: 'asset', fileName: `${name}.html`, source })
      }
    },
  }
}
