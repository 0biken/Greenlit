// Sample runs, defects and a shared report for the HUBE project, for previewing screens with no
// backend (`pnpm dev:mock`) and for the screenshot harness. Shapes follow src/api/schema.d.ts.
import type { DefectDetail, DefectRow, RunDetail, RunRow, SharedReport } from '../api/records'
import { ME, daysAgo, hubeRelease, HUBE_BLOCKERS } from './fixtures'

const fid = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`

// ---- runs --------------------------------------------------------------------------------------

const RUN_STATS = { total: 8, passed: 4, failed: 2, blocked: 1, not_run: 1 }

export const RUN_ROWS: RunRow[] = [
  { display_id: 'RUN-019', number: 19, plan: 'TP-3 Checkout regression', plan_version: '1.4', release: '2.4.1', build: '2.4.1-rc3', environment: 'Staging', state: 'in_progress', started_by: ME.name, started_at: daysAgo(0, 8, 50), ...RUN_STATS },
  { display_id: 'RUN-018', number: 18, plan: 'TP-2 Account and sign-in', plan_version: '2.0', release: '2.4.1', build: '2.4.1-rc2', environment: 'Staging', state: 'complete', started_by: 'Ngozi Eze', started_at: daysAgo(2, 14, 5), total: 12, passed: 12, failed: 0, blocked: 0, not_run: 0 },
  { display_id: 'RUN-017', number: 17, plan: 'TP-3 Checkout regression', plan_version: '1.3', release: '2.4.0', build: '2.4.0', environment: 'Production', state: 'complete', started_by: ME.name, started_at: daysAgo(9, 11, 20), total: 40, passed: 38, failed: 1, blocked: 1, not_run: 0 },
]

const png = (n: number, name: string) => ({ display_id: `EV-${String(n).padStart(4, '0')}`, file_id: fid(n), name, mime: 'image/png', state: 'clean' })
const bug = (n: number, shown_as: string, chip: 'needs_retest' | 'open' | 'retest_failed') => ({ display_id: `BUG-${n}`, number: n, shown_as, chip })

export const RUN_DETAILS: Record<string, RunDetail> = {
  '19': {
    ...RUN_ROWS[0],
    cases: [
      { result_id: fid(101), case: 'TC-0012', title: 'Pay by card with a valid 3-D Secure challenge', preconditions: 'Basket holds one item. Test card 4000 0000 0000 3220.', steps: ['Open the basket and choose Pay by card.', 'Enter the test card details.', 'Complete the 3-D Secure challenge.'], expected: 'The order is placed and the confirmation page shows the order number.', priority: 'critical', outcome: 'passed', note: '', recorded_by: ME.name, recorded_at: daysAgo(0, 9, 5), evidence: [png(310, 'card-3ds-confirmation.png')], defects: [] },
      { result_id: fid(102), case: 'TC-0015', title: 'Card payment times out after 30 seconds', preconditions: 'Payment gateway latency set to 40 seconds.', steps: ['Start card checkout.', 'Submit payment and wait.'], expected: 'The shopper sees a retry message and the basket is kept.', priority: 'high', outcome: 'failed', note: 'Spinner never ends; the basket is emptied after the timeout.', recorded_by: ME.name, recorded_at: daysAgo(0, 9, 12), evidence: [png(311, 'timeout-spinner.png'), png(312, 'console-504.png')], defects: [bug(1042, 'Needs retest', 'needs_retest')] },
      { result_id: fid(103), case: 'TC-0018', title: 'Empty the basket from the checkout page', preconditions: 'Basket holds three items.', steps: ['Open checkout.', 'Remove each item in turn.'], expected: 'An empty-basket message appears without an error.', priority: 'high', outcome: 'failed', note: 'App crashes on removing the last item (Android 14).', recorded_by: ME.name, recorded_at: daysAgo(0, 9, 20), evidence: [png(313, 'empty-basket-crash.png')], defects: [bug(1048, 'Needs retest', 'needs_retest')] },
      { result_id: fid(104), case: 'TC-0021', title: 'Guest user completes checkout', preconditions: 'Signed out, with one item in the basket.', steps: ['Choose Continue as guest.', 'Enter a delivery address.', 'Pay by card.'], expected: 'The order is placed and a receipt is emailed.', priority: 'medium', outcome: 'passed', note: '', recorded_by: ME.name, recorded_at: daysAgo(0, 9, 31), evidence: [], defects: [] },
      { result_id: fid(105), case: 'TC-0027', title: 'Delivery date shows in the order email', preconditions: 'An order has been placed.', steps: ['Open the order email.'], expected: 'The delivery date matches the one chosen at checkout.', priority: 'medium', outcome: 'blocked', note: 'Staging mail relay is down.', recorded_by: ME.name, recorded_at: daysAgo(0, 9, 36), evidence: [], defects: [] },
      { result_id: fid(106), case: 'TC-0031', title: 'Discount code reduces the cart total', preconditions: 'Code SAVE10 is active.', steps: ['Add an item.', 'Apply SAVE10.'], expected: 'The total drops by ten per cent.', priority: 'high', outcome: 'passed', note: '', recorded_by: ME.name, recorded_at: daysAgo(0, 9, 40), evidence: [png(314, 'discount-applied.png')], defects: [] },
      { result_id: fid(107), case: 'TC-0034', title: 'Promo banner links to the right category', preconditions: '', steps: ['Tap the promo banner on the home page.'], expected: 'The category page for the promotion opens.', priority: 'low', outcome: 'passed', note: '', recorded_by: ME.name, recorded_at: daysAgo(0, 9, 44), evidence: [], defects: [] },
      { result_id: fid(108), case: 'TC-0040', title: 'Saved address is offered at checkout', preconditions: 'The account has one saved address.', steps: ['Sign in.', 'Open checkout.'], expected: 'The saved address is preselected.', priority: 'medium', outcome: 'not_run', note: '', recorded_by: null, recorded_at: null, evidence: [], defects: [] },
    ],
  },
  '18': { ...RUN_ROWS[1], cases: [] },
  '17': { ...RUN_ROWS[2], cases: [] },
}

// ---- defects -----------------------------------------------------------------------------------

type Seed = Pick<DefectRow, 'display_id' | 'title' | 'severity' | 'tracker_status' | 'qa_status' | 'shown_as' | 'chip' | 'owner_name' | 'assignee_name' | 'age_days'>
const SEEDS: Seed[] = [
  { display_id: 'BUG-1031', title: 'Cart total ignores discount code', severity: 'critical', tracker_status: 'closed', qa_status: 'retest_failed', shown_as: 'Retest failed', chip: 'retest_failed', owner_name: 'Tunde Bello', assignee_name: 'Tunde Bello', age_days: 12 },
  { display_id: 'BUG-1042', title: 'Payment times out on card checkout', severity: 'critical', tracker_status: 'fixed', qa_status: 'not_retested', shown_as: 'Needs retest', chip: 'needs_retest', owner_name: 'Ada Okafor', assignee_name: 'Femi Adeyemi', age_days: 4 },
  { display_id: 'BUG-1048', title: 'App crashes when the cart is emptied', severity: 'high', tracker_status: 'fixed', qa_status: 'not_retested', shown_as: 'Needs retest', chip: 'needs_retest', owner_name: 'Ada Okafor', assignee_name: 'Femi Adeyemi', age_days: 2 },
  { display_id: 'BUG-1050', title: 'Order email lists the wrong delivery date', severity: 'medium', tracker_status: 'fixed', qa_status: 'not_retested', shown_as: 'Needs retest', chip: 'needs_retest', owner_name: 'Femi Adeyemi', assignee_name: 'Femi Adeyemi', age_days: 1 },
  { display_id: 'BUG-1022', title: 'Postcode lookup rejects valid Lagos addresses', severity: 'medium', tracker_status: 'closed', qa_status: 'verified', shown_as: 'Verified', chip: 'verified', owner_name: 'Ada Okafor', assignee_name: 'Tunde Bello', age_days: 20 },
]

export const DEFECT_ROWS: DefectRow[] = SEEDS.map((s, i) => ({
  ...s,
  id: fid(200 + i),
  release: '2.4.1',
  created_at: daysAgo(s.age_days, 10, 30),
}))

export function defectDetail(no: string): DefectDetail | null {
  const row = DEFECT_ROWS.find((r) => r.display_id === `BUG-${no}`)
  if (!row) return null
  const ev = row.display_id === 'BUG-1042' ? [png(311, 'timeout-spinner.png'), png(312, 'console-504.png')] : [png(330, `${row.display_id.toLowerCase()}-screenshot.png`)]
  return {
    ...row,
    steps: '1. Add any item to the basket.\n2. Choose Pay by card and submit valid test card details.\n3. Wait on the payment screen.',
    expected: 'The payment completes within ten seconds, or the shopper is told to try again and the basket is kept.',
    actual: 'The spinner runs for about 40 seconds, then the basket is emptied and no order is created.',
    owner_id: ME.id,
    assignee_id: '00000000-0000-4000-8000-0000000000b3',
    assigned_at: daysAgo(row.age_days - 1, 11, 0),
    area: 'Checkout',
    origin: 'run',
    review_state: 'accepted',
    created_by: ME.name,
    fixed_at: row.tracker_status === 'fixed' || row.tracker_status === 'closed' ? daysAgo(Math.max(row.age_days - 3, 0), 16, 10) : null,
    fixed_by: row.assignee_name,
    decision: null,
    found_in: { run: 'RUN-019', run_no: 19, case: 'TC-0015', case_title: 'Card payment times out after 30 seconds', result_id: fid(102) },
    requirements: [{ display_id: 'REQ-101', title: 'Card payments complete or fail clearly' }],
    evidence: ev,
    retests: row.display_id === 'BUG-1031'
      ? [{ id: fid(400), outcome: 'failed', by: ME.name, at: daysAgo(1, 17, 4), build: '2.4.1-rc2', environment: 'Staging', evidence: [png(310, 'discount-retest-failed.png')] }]
      : [],
    history: [
      { at: daysAgo(row.age_days, 10, 30), actor: ME.name, text: 'reported this bug from RUN-019' },
      { at: daysAgo(row.age_days - 1, 11, 0), actor: ME.name, text: `assigned it to ${row.assignee_name}` },
      { at: daysAgo(Math.max(row.age_days - 3, 0), 16, 10), actor: row.assignee_name ?? 'Femi Adeyemi', text: 'marked it fixed in Jira' },
    ],
    actions: { triage: false, edit: true, assign: true, set_status: ['open', 'in_progress', 'fixed', 'closed'], retest: row.qa_status === 'not_retested', decide: true, delete: true },
    triage: null,
    merged_into: null,
  }
}

// ---- shared report -----------------------------------------------------------------------------

export function sharedReport(): SharedReport {
  const r = hubeRelease(HUBE_BLOCKERS, null)
  return {
    organisation: 'Karma Groups',
    project: 'Hube checkout',
    version: '2.4.1',
    report: {
      display_id: 'RPT-14',
      state: 'signed',
      template: 'release_report',
      title: 'Release report',
      summary: r.report.summary,
      sections: r.report.sections,
    },
    sign_off: { by: ME.name, at: daysAgo(0, 12, 15), readiness: 'not_ready', reason: 'The client accepted the open risks for a staged roll-out to ten per cent of shoppers.' },
    blockers: r.blockers,
    coverage: r.coverage,
    expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
  }
}
