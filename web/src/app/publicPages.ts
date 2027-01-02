// The pages anyone can open, described once: for the browser tab, for search results and shared
// links, and for readers without JavaScript (scripts/public-html.ts writes these into the build).
// Say only what is true today: no customers, numbers, prices or certifications.

export const SITE = 'https://greenlit.karmagroups.tech'

export type PublicPage = {
  path: string
  title: string
  /** 50 to 160 characters, so search results show all of it. */
  description: string
  /** The page in a few sentences, for `<noscript>`. */
  summary: string[]
}

export const PUBLIC_PAGES = {
  landing: {
    path: '/',
    title: 'Greenlit · Release QA with proof',
    description:
      'Greenlit keeps your requirements, tests, evidence and bugs in one record. Every release ends with a named sign-off you can send to a client.',
    summary: [
      'Greenlit is release QA software for product teams and agencies. It keeps requirements, tests, evidence and bugs in one record.',
      'If a fix has no retest, or a run has no evidence, it shows up in the QA Inbox. Every release ends with a named sign-off you can send to a client.',
      'Greenlit is in private beta. Access is by invitation.',
    ],
  },
  beta: {
    path: '/beta',
    title: 'Apply for the beta · Greenlit',
    description:
      'Software ships faster than teams can check it. Bring one real release to the Greenlit private beta and take it from requirement to a named sign-off.',
    summary: [
      'Greenlit is opening a private beta for product teams that ship their own software.',
      'Apply, get an invitation if the beta fits your team, then take one real release from requirement to a named sign-off.',
      'To apply without JavaScript, email hello@karmagroups.tech.',
    ],
  },
  privacy: {
    path: '/privacy',
    title: 'Privacy Policy · Greenlit',
    description: 'What Greenlit collects, why, which companies help us run it, and how to have your data deleted.',
    summary: ['What Greenlit collects, why, who helps us run it, and how to have it deleted. Greenlit is operated by Karma Groups.'],
  },
  terms: {
    path: '/terms',
    title: 'Terms of Service · Greenlit',
    description: 'The terms for using Greenlit, release QA software operated by Karma Groups.',
    summary: ['The terms for using Greenlit. Greenlit is operated by Karma Groups.'],
  },
  security: {
    path: '/security',
    title: 'Security · Greenlit',
    description: 'How Greenlit keeps organisations apart, protects accounts and files, and limits what AI can do.',
    summary: ['How Greenlit keeps organisations apart, protects accounts and files, and limits what AI can do.'],
  },
  cookies: {
    path: '/cookies',
    title: 'Cookies · Greenlit',
    description: 'What Greenlit stores in your browser and why. There are no advertising or analytics cookies.',
    summary: ['What Greenlit stores in your browser and why. There are no advertising or analytics cookies.'],
  },
} satisfies Record<string, PublicPage>
