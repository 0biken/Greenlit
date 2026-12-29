// The words of the beta page, in reading order. The page renders them, and the build writes them
// into beta.html for readers and crawlers without JavaScript (scripts/public-html.ts).
// Say only what is true today. Every number names its source and links to it.

export const HERO = {
  title: 'Software ships faster than teams can check it.',
  lead: 'Greenlit takes one release from requirement to a named sign-off, and shows what still needs a test, a retest or a decision.',
  status: 'Private beta, by invitation.',
}

// Sonar, State of Code developer survey 2027, published 12 November 2026. Self-reported.
export const SHIFT = {
  title: 'AI writes more of the code. Fewer people always check it.',
  bars: [
    { value: 65, text: 'of the code developers commit is written or heavily assisted by AI.' },
    { value: 39, text: 'completely agree that they always check AI code before committing it. A year earlier it was 48%.' },
  ],
  close: '76% say they produce AI code faster than they can verify it.',
  source: {
    text: 'Sonar developer survey, November 2026: 1,026 developers and engineering managers, in their own estimate.',
    href: 'https://www.sonarsource.com/blog/state-of-code-developer-survey-report-2027/',
  },
}

export const TODAY = {
  title: 'Every release leaves a trail. It ends up in six places.',
  lines: [
    { name: 'The requirement', text: 'is in a document. It changed last week.' },
    { name: 'The test', text: 'is in a spreadsheet. It covers the old version.' },
    { name: 'The bug', text: 'is in a tracker, marked fixed.' },
    { name: 'The retest', text: 'is in somebody’s head.' },
    { name: 'The evidence', text: 'is a screenshot in a chat.' },
    { name: 'The decision', text: 'was a thumbs-up.' },
  ],
}
/** The sheet that turns out to be missing: nobody wrote the retest down. */
export const MISSING = 3

// TestRail, Software Testing & Quality Report, 4th edition: 58% on page 9, 2,751 responses on page 62.
export const COST = {
  title: 'The bug is the cheap part.',
  planned: ['Build it', 'Ship it'],
  unplanned: ['Find it again', 'Reproduce it', 'Fix it', 'Retest it', 'Ship it again'],
  close: 'Only the first two were in the plan.',
  figure: { value: 58, text: 'of teams say rapid releases let defects slip into production.' },
  source: {
    text: 'TestRail, Software Testing & Quality Report, 4th edition: 2,751 responses.',
    href: 'https://www.testrail.com/blog/fourth-edition-software-testing-and-quality-report/',
  },
}

// The photographs beside these are stock. They show the kind of team, never a customer.
export const TEAMS = {
  title: 'Built for small teams that ship often.',
  people: [
    {
      photo: 'pairing',
      name: 'Engineers and QA',
      text: 'You fixed it. Now somebody has to prove it, and remember to.',
      alt: 'A woman reaches for a laptop keyboard while a man beside her studies the code on screen.',
    },
    {
      photo: 'table',
      name: 'Founders and product managers',
      text: 'You are asked if it is ready. You want an answer you can stand behind.',
      alt: 'People with laptops around a meeting table, smiling as a colleague speaks.',
    },
    {
      photo: 'office',
      name: 'Agencies',
      text: 'Several clients, several releases, and each one wants to see the proof.',
      alt: 'An open-plan office with rows of people working at computers.',
    },
  ],
} as const

export const ANSWER = {
  title: 'One release. One record. One name on the decision.',
  points: [
    {
      screen: 'draft',
      title: 'Draft from your PRD',
      text: 'Greenlit proposes requirements and test cases. You approve them.',
      alt: 'Greenlit showing requirements drafted from a PRD, each waiting to be accepted, edited or rejected.',
    },
    {
      screen: 'inbox',
      title: 'Nothing closes quietly',
      text: 'A fix is not done until it is retested, with evidence.',
      alt: 'The QA Inbox, listing bugs that need a retest and the person who owns each one.',
    },
    {
      screen: 'release',
      title: 'Someone signs',
      text: 'Who approved the release, when, and why, kept as it was.',
      alt: 'A signed release in Greenlit, with the name, the date and the written reason for the decision.',
    },
  ],
} as const

// What each kind of tool is good at, checked on 2026-12-29 against the Atlassian Marketplace
// listing for Xray and TestRail's traceability guide. It claims nothing about what they lack.
export const TOOLS = {
  title: 'Keep the tools you like. Greenlit holds the proof.',
  rows: [
    { name: 'Spreadsheets', text: 'Quick to start and easy to share. You keep the links between records by hand.' },
    { name: 'Jira', text: 'Plans and tracks the work. Apps such as Xray add tests and link them to requirements.' },
    { name: 'Test management tools', text: 'Hold cases, runs and results, and trace them back to requirements.' },
    { name: 'Playwright and other test scripts', text: 'Run the same browser checks again and again.' },
    {
      name: 'Greenlit',
      text: 'Follows one release: what was tested, what was fixed but not retested, and who signed it off. It does not run automated tests or manage your project.',
    },
  ],
}

export const HONEST = {
  title: 'What works, and what doesn’t yet.',
  lists: [
    {
      title: 'Works now',
      items: [
        'Requirements and test cases drafted from a PRD',
        'Test runs, bugs and retests, with evidence',
        'Release readiness, a named sign-off and a report you can share',
      ],
    },
    {
      title: 'Not yet',
      items: [
        'Jira, Figma and GitHub connections',
        'Running automated tests',
        'AI drafts you can trust unread. We are still measuring them, so you review each one',
      ],
    },
    {
      title: 'What you get',
      items: ['Early access', 'A direct line to the people building it', 'A say in what comes next'],
    },
  ],
}

export const APPLY = {
  title: 'Bring one real release.',
  lead: 'Tell us how you test today. If the beta fits your team, we email you an invitation.',
}

/** The same story as headings and paragraphs, for the page without JavaScript. */
export const PLAIN: { title: string; text: string[] }[] = [
  { title: HERO.title, text: [HERO.lead, HERO.status] },
  { title: SHIFT.title, text: [...SHIFT.bars.map((b) => `${b.value}% ${b.text}`), SHIFT.close, SHIFT.source.text] },
  { title: TODAY.title, text: TODAY.lines.map((l) => `${l.name} ${l.text}`) },
  {
    title: COST.title,
    text: [
      `${[...COST.planned, ...COST.unplanned].join('. ')}. ${COST.close}`,
      `${COST.figure.value}% ${COST.figure.text}`,
      COST.source.text,
    ],
  },
  { title: TEAMS.title, text: TEAMS.people.map((p) => `${p.name}: ${p.text}`) },
  { title: ANSWER.title, text: ANSWER.points.map((p) => `${p.title}. ${p.text}`) },
  { title: TOOLS.title, text: TOOLS.rows.map((r) => `${r.name}: ${r.text}`) },
  { title: HONEST.title, text: HONEST.lists.map((l) => `${l.title}: ${l.items.join('; ')}.`) },
  { title: APPLY.title, text: [APPLY.lead] },
]
