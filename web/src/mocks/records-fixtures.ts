// Sample sources, screens, requirements, plans, cases and changes for the HUBE project, so every
// project screen can be previewed with no backend. Shapes follow src/api/schema.d.ts.
import type { ScreenSet, ScreenSetRow } from '../api/queries/screens'
import type {
  CaseDetail,
  CaseDraftsDetail,
  ChangeRequest,
  PlanCase,
  PlanDetail,
  PlanDiff,
  PlanVersionDetail,
  RequirementDetail,
  RequirementRow,
  SourceDetail,
  SourceRow,
} from '../api/records'
import { ME, daysAgo } from './fixtures'
import { RUN_DETAILS } from './work-fixtures'

const uid = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const digits = (id: string) => Number(id.replace(/\D/g, ''))

// ---- requirements --------------------------------------------------------------------------------

const requirement = (
  number: number,
  title: string,
  priority: RequirementRow['priority'],
  rest: Partial<RequirementRow> = {},
): RequirementRow => ({
  id: uid(number),
  display_id: `REQ-${number}`,
  number,
  title,
  priority,
  revision: 1,
  review_state: 'accepted',
  origin: 'ai',
  covered: true,
  cases: 2,
  stale_cases: 0,
  updated_at: daysAgo(3),
  ...rest,
})

export const REQUIREMENT_ROWS: RequirementRow[] = [
  requirement(101, 'Card payments complete or fail clearly', 'critical', { cases: 3, revision: 2 }),
  requirement(102, 'Discount codes change the cart total before payment', 'high', { cases: 6 }),
  requirement(105, 'Shoppers can check out as a guest', 'medium', { cases: 1, stale_cases: 1 }),
  requirement(112, 'The order email repeats the delivery date chosen at checkout', 'medium', { origin: 'human' }),
  requirement(118, 'Refunds go back to the original card', 'critical', { covered: false, cases: 0 }),
]

export function requirementDetail(id: string): RequirementDetail | null {
  const row = REQUIREMENT_ROWS.find((r) => r.number === digits(id))
  if (!row) return null
  const text = 'When a card payment fails or times out, the shopper sees what happened, keeps the basket and can try again.'
  return {
    ...row,
    text,
    stated_in: { id: uid(1), title: 'Hube checkout PRD', page: 4 },
    created_by: ME.name,
    created_at: daysAgo(20),
    linked_cases: row.covered
      ? [
          { display_id: 'TC-0012', number: 12, title: 'Pay by card with a valid 3-D Secure challenge', plan: 'TP-3', plan_no: 3, stale: false },
          { display_id: 'TC-0015', number: 15, title: 'Card payment times out after 30 seconds', plan: 'TP-3', plan_no: 3, stale: row.stale_cases > 0 },
        ]
      : [],
    revisions:
      row.revision > 1
        ? [
            { revision: 2, text, at: daysAgo(3), by: ME.name },
            { revision: 1, text: 'When a card payment fails, the shopper sees an error.', at: daysAgo(20), by: ME.name },
          ]
        : [{ revision: 1, text, at: daysAgo(20), by: ME.name }],
    history: [
      { at: daysAgo(20), actor: ME.name, text: 'accepted it from Hube checkout PRD' },
      { at: daysAgo(3), actor: ME.name, text: 'changed the text' },
    ],
    actions: { edit: true },
  }
}

// ---- sources -------------------------------------------------------------------------------------

const source = (n: number, title: string, rest: Partial<SourceRow> = {}): SourceRow => ({
  id: uid(n),
  title,
  kind: 'prd',
  state: 'ready',
  failure: '',
  pages: 6,
  pasted: false,
  file_name: 'hube-checkout-prd.pdf',
  test_data_confirmed: true,
  added_by: ME.name,
  added_at: daysAgo(n),
  drafts: 0,
  accepted: 0,
  rejected: 0,
  job: null,
  screenshot_count: 0,
  imported_defects: 0,
  ...rest,
})

export const SOURCE_ROWS: SourceRow[] = [
  source(1, 'Hube checkout PRD', { drafts: 2, accepted: 1, rejected: 0 }),
  source(2, 'Refund rules from the client call', { pasted: true, file_name: null, pages: 1, accepted: 4 }),
  source(3, 'Checkout brief, scanned', {
    state: 'failed',
    failure: 'This file has no text Greenlit can read. Upload a version with selectable text, or paste the text.',
    file_name: 'brief-scan.pdf',
  }),
]

const PAGE_ONE = 'Checkout\n\nA shopper can pay by card. The payment should complete quickly. If it fails, the basket is kept.\n\n'
const PAGE_TWO = 'Discounts\n\nA discount code changes the cart total before payment. Only one code applies to each order.'
const span = (sentence: string) => {
  const start = (PAGE_ONE + PAGE_TWO).indexOf(sentence)
  return { start, end: start + sentence.length }
}

export function sourceDetail(id: string): SourceDetail | null {
  const row = SOURCE_ROWS.find((s) => s.id === id)
  if (!row) return null
  const item = { origin: 'ai' as const, vague: false, possible_duplicate_of: null, assumptions: [] }
  const failed = row.state === 'failed'
  return {
    ...row,
    screens: [],
    text_pages: failed
      ? []
      : [
          { page: 1, start: 0, text: PAGE_ONE },
          { page: 2, start: PAGE_ONE.length, text: PAGE_TWO },
        ],
    items: failed
      ? []
      : [
          { ...item, id: uid(121), number: 121, display_id: 'REQ-121', title: 'Card payments finish quickly', text: 'A card payment completes quickly.', priority: 'high', review_state: 'draft', page: 1, vague: true, assumptions: ['“Quickly” has no number in the document.'], ...span('The payment should complete quickly.') },
          { ...item, id: uid(122), number: 122, display_id: 'REQ-122', title: 'One discount code for each order', text: 'Only one discount code applies to an order.', priority: 'medium', review_state: 'draft', page: 2, possible_duplicate_of: 'REQ-102', ...span('Only one code applies to each order.') },
          { ...item, id: uid(101), number: 101, display_id: 'REQ-101', title: 'Card payments complete or fail clearly', text: 'If a payment fails, the basket is kept.', priority: 'critical', review_state: 'accepted', page: 1, ...span('If it fails, the basket is kept.') },
        ],
    gaps: failed ? [] : ['The document does not say how long a payment may take.', 'It does not say what happens to an expired discount code.'],
    left_out: 0,
    allowance_message: '',
    fast_accepts: null,
    actions: { review: true, import_report: false },
  }
}

// ---- screens -------------------------------------------------------------------------------------

export const SCREEN_ROWS: ScreenSetRow[] = [
  { id: uid(501), title: 'Mobile checkout', state: 'ready', screens: 2, ideas: 3, flows: 1, created_at: daysAgo(5) },
  { id: uid(502), title: 'Account pages', state: 'parsing', screens: 6, ideas: 0, flows: 0, created_at: daysAgo(0) },
]

const screenshot = (label: string) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="390" height="640"><rect width="390" height="640" fill="#f3f4f6"/><rect x="24" y="96" width="342" height="120" rx="8" fill="#fff" stroke="#d1d5db"/><rect x="24" y="544" width="342" height="56" rx="8" fill="#374151"/><text x="195" y="56" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#374151">${label}</text></svg>`,
  )

export function screenSet(id: string): ScreenSet | null {
  const row = SCREEN_ROWS.find((s) => s.id === id)
  if (!row) return null
  const idea = { kind: 'positive', assumption: false, state: 'draft' as const, reject_reason: '' }
  const ready = row.state === 'ready'
  return {
    ...row,
    failure: '',
    notice: '',
    can_edit: true,
    job: ready ? null : { state: 'running', running: true, progress: 'Reading screen 2 of 6', error: '' },
    screen_list: ready
      ? [
          {
            id: uid(511), label: 'S1', position: 1, name: 'Basket', purpose: 'Shows the items and the total before payment.', width: 390, height: 640, image_url: screenshot('Basket'),
            ideas: [
              { ...idea, id: uid(521), title: 'The total matches the items', steps: ['Add two items.', 'Open the basket.'], expected: 'The total is the sum of both prices.', region: { x: 0.06, y: 0.15, width: 0.88, height: 0.19 } },
              { ...idea, id: uid(522), title: 'Checkout is blocked when the basket is empty', kind: 'negative', assumption: true, steps: ['Remove every item.', 'Choose Checkout.'], expected: 'The button is off and the page says the basket is empty.', region: { x: 0.06, y: 0.85, width: 0.88, height: 0.09 } },
            ],
          },
          {
            id: uid(512), label: 'S2', position: 2, name: 'Payment', purpose: 'Takes card details.', width: 390, height: 640, image_url: screenshot('Payment'),
            ideas: [{ ...idea, id: uid(523), state: 'accepted', title: 'A declined card keeps the basket', kind: 'edge', steps: ['Pay with a declined test card.'], expected: 'The shopper sees why it failed and can try again.', region: null }],
          },
        ]
      : [],
    flow_list: ready
      ? [
          {
            id: uid(531),
            name: 'Buy one item',
            steps: [
              { screen_id: uid(511), label: 'S1', name: 'Basket', action: 'Choose Checkout' },
              { screen_id: uid(512), label: 'S2', name: 'Payment', action: 'Enter the card and pay' },
            ],
          },
        ]
      : [],
  }
}

// ---- plans and cases -----------------------------------------------------------------------------

const LINKED = { display_id: 'REQ-101', number: 101, title: 'Card payments complete or fail clearly', stale: false }

const PLAN_CASES: PlanCase[] = RUN_DETAILS['19'].cases.map((c) => ({
  case: c.case,
  number: digits(c.case),
  revision: 1,
  title: c.title,
  preconditions: c.preconditions,
  steps: c.steps,
  expected: c.expected,
  priority: c.priority,
  regression: c.priority === 'critical',
  requirements: [LINKED],
  stale: c.case === 'TC-0021' || c.case === 'TC-0034',
}))

const PLAN_TITLES: Record<number, string> = { 2: 'Account and sign-in', 3: 'Checkout regression' }

export function planDetail(id: string): PlanDetail | null {
  const number = digits(id)
  const title = PLAN_TITLES[number]
  if (!title) return null
  const cases = PLAN_CASES.length
  return {
    display_id: `TP-${number}`,
    number,
    title,
    scope: 'Card, guest and discount checkout on web and Android.',
    case_drafts: 2,
    version: '1.4',
    versions: [
      { number: '1.5', state: 'draft', cases: cases + 1, approved_by: null, approved_at: null },
      { number: '1.4', state: 'published', cases, approved_by: 'Ngozi Eze', approved_at: daysAgo(2) },
      { number: '1.3', state: 'superseded', cases: cases - 1, approved_by: ME.name, approved_at: daysAgo(16) },
    ],
    draft: { cases: cases + 1, submitted_by: null, submitted_at: null },
    uncovered: [{ display_id: 'REQ-118', title: 'Refunds go back to the original card', priority: 'critical' }],
    actions: { edit: true, approve: true },
  }
}

export const planVersion = (number: string): PlanVersionDetail => ({
  number,
  state: number === '1.4' ? 'published' : number === '1.3' ? 'superseded' : 'draft',
  cases: PLAN_CASES,
})

export const PLAN_DIFF: PlanDiff = {
  added: [{ case: 'TC-0044', number: 44, title: 'Refund a paid order to the same card' }],
  removed: [{ case: 'TC-0009', number: 9, title: 'Pay with a stored gift card' }],
  changed: [
    {
      case: 'TC-0015',
      number: 15,
      title: 'Card payment times out after 30 seconds',
      changes: [{ field: 'expected', before: 'The shopper sees an error.', after: 'The shopper sees a retry message and the basket is kept.' }],
      steps: [
        { op: 'same', text: 'Start card checkout.', before: 1, after: 1 },
        { op: 'removed', text: 'Wait for the page to reload.', before: 2, after: null },
        { op: 'added', text: 'Submit payment and wait.', before: null, after: 2 },
      ],
    },
  ],
  unchanged_count: 1,
  unchanged: [{ case: 'TC-0012', number: 12, title: 'Pay by card with a valid 3-D Secure challenge' }],
}

export function caseDrafts(id: string): CaseDraftsDetail | null {
  const plan = planDetail(id)
  if (!plan) return null
  const requirements = [{ display_id: 'REQ-118', number: 118, title: 'Refunds go back to the original card', text: 'A refund is paid to the card used for the order.' }]
  const draft = { review_state: 'draft' as const, requirements, assumptions: [], possible_duplicate_of: null }
  return {
    plan: plan.display_id,
    plan_no: plan.number,
    title: plan.title,
    drafts: 2,
    accepted: 1,
    rejected: 0,
    items: [
      { ...draft, case: 'TC-0044', number: 44, title: 'Refund a paid order to the same card', case_type: 'positive', priority: 'critical', preconditions: 'An order was paid by card.', steps: ['Open the order.', 'Choose Refund.', 'Confirm the amount.'], expected: 'The refund goes to the card used for the order.' },
      { ...draft, case: 'TC-0045', number: 45, title: 'Refund an order when the card has expired', case_type: 'edge', priority: 'high', preconditions: 'The card used has since expired.', steps: ['Open the order.', 'Choose Refund.'], expected: 'The person is told how the refund will be paid.', assumptions: ['The requirement does not mention expired cards.'], possible_duplicate_of: 'TC-0044' },
      { ...draft, case: 'TC-0046', number: 46, title: 'Refund part of an order', case_type: 'positive', priority: 'medium', preconditions: '', steps: ['Refund one of two items.'], expected: 'Only that item is refunded.', review_state: 'accepted' },
    ],
    gaps: ['No requirement says how long a refund takes.'],
    left_out: 0,
    job: null,
    allowance_message: '',
    fast_accepts: null,
    actions: { review: true },
  }
}

export function caseDetail(id: string): CaseDetail | null {
  const found = PLAN_CASES.find((c) => c.number === digits(id))
  if (!found) return null
  return {
    ...found,
    retired: false,
    plans: [{ display_id: 'TP-3', number: 3, title: 'Checkout regression', version: '1.4', revision: 1 }],
    revisions: [{ revision: 1, title: found.title, at: daysAgo(16), by: ME.name }],
    results: [
      { run: 'RUN-019', run_no: 19, outcome: 'failed', at: daysAgo(0, 9, 12), revision: 1 },
      { run: 'RUN-017', run_no: 17, outcome: 'passed', at: daysAgo(9, 11, 40), revision: 1 },
    ],
  }
}

// ---- change requests -----------------------------------------------------------------------------

const task = { assignee_id: null, assignee: null, state: 'todo', origin: 'ai' }

export const CHANGES: ChangeRequest[] = [
  {
    id: uid(701),
    display_id: 'CR-12',
    title: 'Add fallback for unavailable card network',
    description: 'If the main card network is down, send the payment through the second one and tell the shopper nothing has been lost.',
    state: 'analysed',
    release: null,
    release_name: '2.4.1',
    raised_by: 'Ngozi Eze',
    impact: {
      risk: 'Payment is a critical path. Every card case needs a rerun before release.',
      requirements: ['REQ-101'],
      cases: ['TC-0012', 'TC-0015'],
      reruns: ['TC-0021'],
    },
    job_id: null,
    tasks: [
      { ...task, id: uid(711), position: 1, kind: 'change_requirement', title: 'Say what happens when a card network is down', detail: 'Add the fallback and its message.', refs: ['REQ-101'], review_state: 'accepted' },
      { ...task, id: uid(712), position: 2, kind: 'dev_task', title: 'Route payments to the second network', detail: '', refs: [], review_state: 'accepted', assignee_id: '00000000-0000-4000-8000-0000000000b3', assignee: 'Femi Adeyemi' },
      { ...task, id: uid(713), position: 3, kind: 'write_case', title: 'Test a payment while the main network is down', detail: '', refs: ['REQ-101'], review_state: 'draft' },
    ],
  },
  {
    id: uid(702),
    display_id: 'CR-13',
    title: 'Show delivery slots before payment',
    description: 'Shoppers choose a slot in the basket.',
    state: 'draft',
    release: null,
    release_name: null,
    raised_by: ME.name,
    impact: {},
    job_id: null,
    tasks: [],
  },
]
