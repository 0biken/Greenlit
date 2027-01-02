import { delay, http, HttpResponse } from 'msw'
import type { OrgExport, TrashItem } from '../api/queries'
import type { Blocker, InboxItem, ReleaseDetail } from '../api/records'
import type { StaffBetaApplication } from '../api/staffQueries'
import {
  HUBE_BLOCKERS,
  INBOX_ITEMS,
  ME,
  ORG,
  PROJECTS,
  SUMMARIES,
  daysAgo,
  hubeRelease,
  inboxFrom,
  newProjectSummary,
} from './fixtures'
import {
  CHANGES,
  PLAN_DIFF,
  REQUIREMENT_ROWS,
  SCREEN_ROWS,
  SOURCE_ROWS,
  caseDetail,
  caseDrafts,
  planDetail,
  planVersion,
  requirementDetail,
  screenSet,
  sourceDetail,
} from './records-fixtures'
import { DEFECT_ROWS, RUN_DETAILS, RUN_ROWS, defectDetail, sharedReport } from './work-fixtures'

// In-memory state so actions (snooze, retest, sign-off) change what later requests return.
let items: InboxItem[] = structuredClone(INBOX_ITEMS)
let blockers = structuredClone(HUBE_BLOCKERS)
const daysFrom = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
let trash: TrashItem[] = [
  { kind: 'defect', id: '50000000-0000-4000-8000-000000000001', display_id: 'BUG-1029', title: 'Duplicate of the discount bug', deleted_at: daysAgo(3), purge_at: daysFrom(27) },
  { kind: 'project', id: '50000000-0000-4000-8000-000000000002', display_id: 'PILO', title: 'Pilot project', deleted_at: daysAgo(12), purge_at: daysFrom(18) },
]
let signOff: ReleaseDetail['sign_off'] = null

const SIGNED_OUT_KEY = 'greenlit.mock.signedOut'
const STAFF_MOCK_KEY = 'greenlit.mock.staff'
// A new account, for previewing guided setup: `{}` is someone with no organisation yet. What they
// do is kept here, so a reload carries on. Set it from the console or a test.
const SETUP_KEY = 'greenlit.mock.setup'
type MockSetup = {
  name?: string
  org?: { slug: string; name: string }
  mfa?: boolean
  role?: string
  projects?: { id: string; key: string; name: string; client_name: string }[]
}
const pictures: Record<'logo_url' | 'photo_url', string | null> = { logo_url: null, photo_url: null }
const mockSetup = (): MockSetup | null => JSON.parse(localStorage.getItem(SETUP_KEY) ?? 'null')
const saveSetup = (more: MockSetup) => localStorage.setItem(SETUP_KEY, JSON.stringify({ ...mockSetup(), ...more }))
const mockMe = () => {
  const s = mockSetup()
  if (!s) return ME
  const organisation = s.org && { ...ORG, ...s.org }
  return {
    ...ME,
    name: s.name ?? '',
    mfa_enabled: Boolean(s.mfa),
    memberships: organisation ? [{ organisation, role: s.role ?? 'owner', status: 'active', needs_mfa: !s.mfa }] : [],
  }
}
const mockSignedOut = () => localStorage.getItem(SIGNED_OUT_KEY) === '1'
// Which staff role to be (superadmin unless set), to see what the others can reach.
const mockStaffRole = () => localStorage.getItem('greenlit.mock.staffRole') ?? 'superadmin'
const mockInviteOnly = () => localStorage.getItem('greenlit.mock.inviteOnly') === '1'
const mockIsStaff = () => localStorage.getItem(STAFF_MOCK_KEY) === '1'

const wait = () => delay(import.meta.env.MODE === 'test' ? 0 : 280 + Math.random() * 220)

// The server's own wording: api/apps/reports/recommend.py, BLOCKER_TEXT.
const BLOCKER_TEXT: Record<Blocker['type'], (id: string) => string> = {
  closed_failed_retest: (id) => `${id} was closed although its last retest failed. Reopen or retest it.`,
  open_critical: (id) => `${id} is a critical defect that is still open.`,
  needs_retest: (id) => `${id} is fixed and waiting for a retest.`,
  unfiled_failure: (id) => `${id} failed and has no defect filed. File one, or rerun it.`,
  uncovered_critical: (id) => `${id} is a critical requirement with no test case. Add one.`,
}

// An export takes a few seconds to prepare, like the real one.
let exportStartedAt = 0
function orgExport(startedAt: number): OrgExport {
  if (!startedAt) return { job: null, url: null, ready_at: null, expires_at: null }
  const running = Date.now() - startedAt < 4000
  const job = {
    id: '00000000-0000-4000-8000-0000000000e1',
    kind: 'org_export',
    state: running ? 'running' : 'succeeded',
    running,
    progress: running ? 'Adding the files' : '',
    done: 0,
    total: 0,
    error: '',
  }
  if (running) return { job, url: null, ready_at: null, expires_at: null }
  return {
    job,
    url: '/files/sample-export.zip',
    ready_at: new Date(startedAt + 4000).toISOString(),
    expires_at: new Date(startedAt + 7 * 86_400_000).toISOString(),
  }
}

/** Sample versions of the Inbox, dashboard, release, retest and sign-off endpoints. */
export const sampleHandlers = [
  http.post('/api/beta/applications/', async () => {
    await wait()
    return HttpResponse.json({ received: true }, { status: 201 })
  }),

  http.get('/api/inbox/', async ({ request }) => {
    await wait()
    const snoozed = new URL(request.url).searchParams.get('snoozed') === '1'
    if (snoozed) {
      return HttpResponse.json({ ...inboxFrom(items), items: items.filter((i) => i.snoozed_until) })
    }
    return HttpResponse.json(inboxFrom(items))
  }),

  http.post('/api/inbox/:id/snooze/', async ({ params, request }) => {
    await wait()
    const { reason, until } = (await request.json()) as { reason: string; until: string }
    if (!reason?.trim()) return HttpResponse.json({ reason: ['Give a reason.'] }, { status: 400 })
    items = items.map((i) => (i.id === params.id ? { ...i, snoozed_until: until, snooze_reason: reason } : i))
    return new HttpResponse(null, { status: 204 })
  }),

  http.post('/api/inbox/:id/unsnooze/', async ({ params }) => {
    await wait()
    items = items.map((i) => (i.id === params.id ? { ...i, snoozed_until: null, snooze_reason: null } : i))
    return new HttpResponse(null, { status: 204 })
  }),

  // M5-05: a retest with evidence. Passed gives Verified; failed gives Retest failed.
  http.post('/api/projects/:key/defects/:displayId/retests/', async ({ params, request }) => {
    await wait()
    const { outcome, evidence_file_ids } = (await request.json()) as {
      outcome: 'passed' | 'failed'
      evidence_file_ids: string[]
    }
    if (!evidence_file_ids?.length) {
      return HttpResponse.json({ detail: 'Attach evidence: a screenshot, recording or log.', code: 'evidence' }, { status: 400 })
    }
    const id = String(params.displayId).toUpperCase()
    if (outcome === 'passed') {
      items = items.filter((i) => i.display_id !== id)
      blockers = blockers.filter((b) => b.display_id !== id)
    } else {
      items = items.map((i) =>
        i.display_id === id ? { ...i, group: 'closed_failed_retest', critical: true, status: 'retest_failed', age_days: 0, next_action: 'open' } : i,
      )
      blockers = blockers.map((b) => (b.display_id === id ? { ...b, type: 'closed_failed_retest', age_days: 0 } : b))
    }
    return HttpResponse.json({ display_id: id, outcome }, { status: 201 })
  }),

  http.get('/api/projects/:key/metrics/', async () => {
    await wait()
    return HttpResponse.json({
      open_defects: 4,
      awaiting_retest: 2,
      verified_defects: 1,
      escaped_closures: 1,
      avg_retest_lag_hours: 14.5,
      reminder_action_rate_72h: 82.0,
    })
  }),

  http.get('/api/ai/usage/', async () => {
    await wait()
    return HttpResponse.json({
      used: 142,
      allowance: 2000,
      left: 1858,
      resets_on: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      tokens_per_credit: 1000,
      by_feature: [
        { feature: 'draft_requirements', calls: 4, tokens_in: 68000, tokens_out: 14000, credits: 82 },
        { feature: 'draft_defect', calls: 3, tokens_in: 48000, tokens_out: 12000, credits: 60 },
      ],
    })
  }),

  http.get('/api/search/', async () => {
    await wait()
    return HttpResponse.json([])
  }),

  http.get('/api/org/export/', async () => {
    await wait()
    return HttpResponse.json(orgExport(exportStartedAt))
  }),

  http.post('/api/org/export/', async () => {
    await wait()
    exportStartedAt = Date.now()
    return HttpResponse.json(orgExport(exportStartedAt), { status: 202 })
  }),

  http.get('/api/trash/', async () => {
    await wait()
    return HttpResponse.json(trash)
  }),

  http.post('/api/trash/restore/', async ({ request }) => {
    await wait()
    const { id } = (await request.json()) as { id: string }
    trash = trash.filter((t) => t.id !== id)
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('/api/projects/:key/summary/', async ({ params }) => {
    await wait()
    const key = String(params.key).toUpperCase()
    const summary = SUMMARIES[key]
    if (!summary) {
      const p = PROJECTS.find((x) => x.key === key)
      return HttpResponse.json(newProjectSummary(key, p?.name, p?.client_name))
    }
    if (key === 'HUBE' && summary.release) {
      const r = hubeRelease(blockers, signOff)
      return HttpResponse.json({
        ...summary,
        release: { ...summary.release, readiness: r.readiness, blockers: blockers.length },
        open_work: summary.open_work.map((w) =>
          w.kind === 'needs_retest' ? { ...w, count: blockers.filter((b) => b.type === 'needs_retest').length } : w,
        ),
      })
    }
    return HttpResponse.json(summary)
  }),

  http.get('/api/projects/:key/recommendations/', async () => {
    await wait()
    return HttpResponse.json(
      blockers.map((b) => ({
        kind: b.type,
        rank: 1,
        text: `${BLOCKER_TEXT[b.type](b.display_id)} (${b.title})`,
        action: b.type === 'uncovered_critical' ? 'add_case' : 'retest',
        refs: [b.display_id],
        release: '2.4.1',
      })),
    )
  }),

  http.get('/api/projects/:key/releases/:version/', async ({ params }) => {
    await wait()
    if (String(params.key).toUpperCase() !== 'HUBE' || params.version !== '2.4.1') {
      return HttpResponse.json({ detail: 'Not found.' }, { status: 404 })
    }
    return HttpResponse.json(hubeRelease(blockers, signOff))
  }),

  http.post('/api/projects/:key/releases/:version/sign-off/', async ({ request }) => {
    await wait()
    const { reason } = (await request.json()) as { reason?: string }
    const ready = blockers.length === 0
    if (!ready && !reason?.trim()) {
      return HttpResponse.json({ reason: ['Say why you are signing off while not ready.'] }, { status: 400 })
    }
    signOff = {
      by: ME.name,
      at: new Date().toISOString(),
      readiness: ready ? 'ready' : 'not_ready',
      reason: reason?.trim() || null,
    }
    return HttpResponse.json(hubeRelease(blockers, signOff))
  }),
]

/** Stand-ins for endpoints that do exist, for previewing the UI with no backend (VITE_MOCKS=all). */
export const backendHandlers = [
  http.post('/api/projects/:key/files/', async ({ request }) => {
    const { name, size } = (await request.json()) as { name: string; size: number }
    const id = crypto.randomUUID()
    return HttpResponse.json(
      {
        file: { id, kind: 'evidence', name, size_bytes: size, state: 'pending' },
        upload: { method: 'PUT', url: `/files/local/upload/${id}/`, fields: {}, headers: {}, expires_at: new Date().toISOString() },
      },
      { status: 201 },
    )
  }),
  http.put('/files/local/upload/:token/', async () => {
    await wait()
    return new HttpResponse(null, { status: 204 })
  }),
  http.post('/api/files/:id/complete/', () => HttpResponse.json({ state: 'scanning' }, { status: 202 })),
  http.get('/_allauth/browser/v1/config', () => HttpResponse.json({ status: 200, data: {} })),
  // Mock sign-in state lives in localStorage so it survives reloads: signed in unless the flag is set.
  // Sign-out (DELETE) sets it, sign-in (POST login) clears it. The screenshot harness sets it directly.
  http.get('/_allauth/browser/v1/auth/session', () =>
    mockSignedOut()
      ? HttpResponse.json({ status: 401, data: { flows: [{ id: 'login' }] }, meta: { is_authenticated: false } }, { status: 401 })
      : HttpResponse.json({ status: 200, data: { user: { email: ME.email } }, meta: { is_authenticated: true } }),
  ),
  http.post('/_allauth/browser/v1/auth/login', () => {
    localStorage.removeItem(SIGNED_OUT_KEY)
    return HttpResponse.json({ status: 200, data: {}, meta: { is_authenticated: true } })
  }),
  http.delete('/_allauth/browser/v1/auth/session', () => {
    localStorage.setItem(SIGNED_OUT_KEY, '1')
    return HttpResponse.json({ status: 401, data: { flows: [] }, meta: { is_authenticated: false } }, { status: 401 })
  }),
  // Two-step setup: allauth answers 404 with a fresh secret until an authenticator is added.
  http.get('/_allauth/browser/v1/account/authenticators/totp', () =>
    HttpResponse.json(
      {
        status: 404,
        meta: {
          secret: 'SAMPLESECRETONLYFORPREVIEW234567',
          totp_url: 'otpauth://totp/Greenlit:ada%40karmagroups.example?secret=SAMPLESECRETONLYFORPREVIEW234567&issuer=Greenlit',
        },
      },
      { status: 404 },
    ),
  ),
  http.post('/_allauth/browser/v1/account/authenticators/totp', () => {
    if (mockSetup()) saveSetup({ mfa: true })
    return HttpResponse.json({ status: 200, data: {} })
  }),
  http.get('/_allauth/browser/v1/account/authenticators/recovery-codes', () =>
    HttpResponse.json({
      status: 200,
      data: { unused_codes: ['sample-01', 'sample-02', 'sample-03', 'sample-04', 'sample-05', 'sample-06'] },
    }),
  ),
  http.get('/api/me/', () =>
    HttpResponse.json(
      mockIsStaff()
        ? { ...ME, is_staff: true, needs_staff_mfa: false, staff_roles: [mockStaffRole()] }
        : { ...mockMe(), can_create_org: !mockInviteOnly() },
    ),
  ),
  http.patch('/api/me/', async ({ request }) => {
    const body = (await request.json()) as { name?: string }
    if (mockSetup()) saveSetup({ name: body.name })
    return HttpResponse.json({ ...mockMe(), ...body })
  }),
  http.post('/api/orgs/', async ({ request }) => {
    const { name } = (await request.json()) as { name: string }
    const org = { slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name }
    saveSetup({ org })
    return HttpResponse.json({ ...ORG, ...org }, { status: 201 })
  }),
  http.post('/api/invites/accept/', async ({ request }) => {
    const { token } = (await request.json()) as { token: string }
    if (token === 'refused') {
      return HttpResponse.json({ detail: 'This invitation is not valid.', code: 'invalid_invitation' }, { status: 400 })
    }
    if (token === 'server-down') return HttpResponse.json({ detail: 'Unavailable' }, { status: 503 })
    const org = { slug: 'northwind', name: 'Northwind' }
    if (mockSetup()) saveSetup({ org })
    // An organisation staff made for a beta applicant has nothing in it yet.
    const needs_setup = localStorage.getItem('greenlit.mock.newOrg') === '1'
    return HttpResponse.json(mockSetup() ? { ...ORG, ...org, needs_setup } : ORG)
  }),
  http.get('/api/org/', () => HttpResponse.json({ ...ORG, ...mockSetup()?.org, role: 'owner', ...pictures })),
  ...(['logo', 'my-photo'] as const).flatMap((path) => {
    const field = path === 'logo' ? 'logo_url' : 'photo_url'
    return [
      http.put(`/api/org/${path}/`, async ({ request }) => {
        await wait()
        const file = (await request.formData()).get('image') as File
        // The server goes by the bytes, not the name (api/apps/files/identity.py).
        const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
        if (![0x89, 0xff, 0x52].includes(head[0])) {
          return HttpResponse.json({ detail: 'Use a PNG, JPEG or WebP picture.', code: 'unsupported_type' }, { status: 400 })
        }
        pictures[field] = URL.createObjectURL(file)
        return HttpResponse.json({ [field]: pictures[field] })
      }),
      http.delete(`/api/org/${path}/`, async () => {
        await wait()
        pictures[field] = null
        return new HttpResponse(null, { status: 204 })
      }),
    ]
  }),
  // What a file link answers once its 15 minutes are up.
  http.get('/files/local/download/expired/', () => new HttpResponse(null, { status: 403 })),
  http.get('/api/flags/', () => HttpResponse.json({ enabled: ['plan', 'shot', 'imp', 'tc', 'run', 'def', 'inb', 'rpt'] })),
  ...(() => {
    const defaultSettings = {
      stale_after_days: 30,
      retest_escalation_hours: [48, 96] as [number, number],
      aging_days: { critical: 2, high: 7, medium: 14, low: 30 },
      fixer_cannot_verify: true,
      stage: 'pre_launch' as 'pre_launch' | 'live',
    }
    const projectStore = PROJECTS.map((p) => ({ ...p, settings: structuredClone(defaultSettings) }))
    const memberStore = [
      { user_id: ME.id, email: ME.email, name: ME.name, role: 'owner', status: 'active' },
      { user_id: 'u2', email: 'ngozi@karmagroups.example', name: 'Ngozi Eze', role: 'qa_lead', status: 'active', photo_url: '/files/local/download/expired/' },
      { user_id: 'u3', email: 'femi@karmagroups.example', name: 'Femi Adeyemi', role: 'developer', status: 'active' },
    ]
    const inviteStore = [
      {
        id: 'inv-1',
        email: 'tunde@karmagroups.example',
        role: 'qa_engineer',
        expires_at: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        invited_by: ME.email,
      },
    ]
    return [
      http.get('/api/projects/', async () => {
        await wait()
        return HttpResponse.json(mockSetup()?.projects ?? (mockSetup() ? [] : projectStore))
      }),
      http.post('/api/projects/', async ({ request }) => {
        await wait()
        const body = (await request.json()) as { name: string; key: string; client_name?: string }
        const refuse = (detail: string) => HttpResponse.json({ detail, code: 'invalid' }, { status: 400 })
        const setup = mockSetup()
        // The server's own wording: create_project in api/apps/core/services.py.
        if (setup && body.key === 'HUBE') {
          return refuse('A deleted project still uses that key. Restore it from the trash, or pick another key.')
        }
        if ((setup ? (setup.projects ?? []) : projectStore).some((p) => p.key === body.key)) {
          return refuse('That project key is already used in this organisation.')
        }
        const created = { id: crypto.randomUUID(), key: body.key, name: body.name, client_name: body.client_name ?? '' }
        if (setup) saveSetup({ projects: [...(setup.projects ?? []), created] })
        else projectStore.push({ ...created, settings: structuredClone(defaultSettings) })
        return HttpResponse.json(created, { status: 201 })
      }),
      http.get('/api/projects/:key/', ({ params }) => {
        const p = projectStore.find((x) => x.key === String(params.key).toUpperCase())
        return p ? HttpResponse.json(p) : HttpResponse.json({ detail: 'Not found.' }, { status: 404 })
      }),
      http.patch('/api/projects/:key/', async ({ params, request }) => {
        const p = projectStore.find((x) => x.key === String(params.key).toUpperCase())
        if (!p) return HttpResponse.json({ detail: 'Not found.' }, { status: 404 })
        const body = (await request.json()) as Record<string, any>
        if (typeof body.name === 'string') p.name = body.name
        if (typeof body.client_name === 'string') p.client_name = body.client_name
        if (body.settings && typeof body.settings === 'object') {
          p.settings = { ...p.settings, ...body.settings }
        }
        return HttpResponse.json(p)
      }),
      http.get('/api/members/', () =>
        HttpResponse.json(memberStore.map((m) => ({ photo_url: m.user_id === ME.id ? pictures.photo_url : null, ...m }))),
      ),
      http.patch('/api/members/:userId/', async ({ params, request }) => {
        const m = memberStore.find((x) => x.user_id === params.userId)
        if (!m) return HttpResponse.json({ detail: 'Not found.' }, { status: 404 })
        const body = (await request.json()) as { role: string }
        m.role = body.role
        return HttpResponse.json(m)
      }),
      http.delete('/api/members/:userId/', ({ params }) => {
        const idx = memberStore.findIndex((x) => x.user_id === params.userId)
        if (idx < 0) return HttpResponse.json({ detail: 'Not found.' }, { status: 404 })
        memberStore.splice(idx, 1)
        return new HttpResponse(null, { status: 204 })
      }),
      http.get('/api/invites/', () => HttpResponse.json(inviteStore)),
      http.post('/api/invites/', async ({ request }) => {
        const body = (await request.json()) as { email: string; role: string }
        if (memberStore.some((m) => m.email === body.email)) {
          return HttpResponse.json({ detail: 'That person is already a member.', code: 'invalid' }, { status: 400 })
        }
        const created = {
          id: crypto.randomUUID(),
          email: body.email,
          role: body.role,
          expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          invited_by: ME.email,
        }
        inviteStore.unshift(created)
        return HttpResponse.json(created, { status: 201 })
      }),
      http.delete('/api/invites/:inviteId/', ({ params }) => {
        const idx = inviteStore.findIndex((x) => x.id === params.inviteId)
        if (idx < 0) return HttpResponse.json({ detail: 'Not found.' }, { status: 404 })
        inviteStore.splice(idx, 1)
        return new HttpResponse(null, { status: 204 })
      }),
    ]
  })(),
]

const notFound = () => HttpResponse.json({ detail: 'Not found.' }, { status: 404 })

const sampleList = (path: string, rows: object[]) => [
  http.get(`/api/projects/:key/${path}/`, async () => {
    await wait()
    return HttpResponse.json(rows)
  }),
]
const sampleRecord = (path: string, find: (id: string) => object | null) => [
  http.get(`/api/projects/:key/${path}/`, async ({ params }) => {
    await wait()
    const record = find(String(params.id))
    return record ? HttpResponse.json(record) : notFound()
  }),
]

/** Runs, defects, releases, plans, people and a share link: what the HUBE work screens read. */
export const workHandlers = [
  http.get('/api/projects/:key/runs/', async () => {
    await wait()
    return HttpResponse.json(RUN_ROWS)
  }),
  http.get('/api/projects/:key/runs/:no/', async ({ params }) => {
    await wait()
    const run = RUN_DETAILS[String(params.no)]
    return run ? HttpResponse.json(run) : notFound()
  }),
  http.get('/api/projects/:key/defects/', async () => {
    await wait()
    return HttpResponse.json(DEFECT_ROWS)
  }),
  http.get('/api/projects/:key/defects/:no/', async ({ params }) => {
    await wait()
    const d = defectDetail(String(params.no))
    return d ? HttpResponse.json(d) : notFound()
  }),
  http.delete('/api/projects/:key/defects/:no/', () => new HttpResponse(null, { status: 204 })),
  http.delete('/api/projects/:key/', () => new HttpResponse(null, { status: 204 })),
  http.get('/api/projects/:key/releases/', () =>
    HttpResponse.json([
      { version: '2.4.1', due: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10), state: 'open', runs: 2 },
      { version: '2.4.0', due: new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10), state: 'signed_off', runs: 1 },
    ]),
  ),
  http.get('/api/projects/:key/plans/', () =>
    HttpResponse.json([
      { display_id: 'TP-3', number: 3, title: 'Checkout regression', version: '1.4', cases: 46, has_draft: false, draft_submitted: false, case_drafts: 0 },
      { display_id: 'TP-2', number: 2, title: 'Account and sign-in', version: '2.0', cases: 12, has_draft: false, draft_submitted: false, case_drafts: 0 },
    ]),
  ),
  ...sampleList('sources', SOURCE_ROWS),
  ...sampleList('screens', SCREEN_ROWS),
  ...sampleList('requirements', REQUIREMENT_ROWS),
  ...sampleList('changes', CHANGES),
  ...sampleRecord('sources/:id', sourceDetail),
  ...sampleRecord('screens/:id', screenSet),
  ...sampleRecord('requirements/:id', requirementDetail),
  ...sampleRecord('plans/:id', planDetail),
  ...sampleRecord('plans/:id/case-drafts', caseDrafts),
  ...sampleRecord('cases/:id', caseDetail),
  http.get('/api/projects/:key/plans/:id/versions/:version/', ({ params }) =>
    HttpResponse.json(planVersion(String(params.version))),
  ),
  http.get('/api/projects/:key/plans/:id/diff/', () => HttpResponse.json(PLAN_DIFF)),
  http.get('/api/projects/:key/members/', () =>
    HttpResponse.json([
      { user_id: ME.id, email: ME.email, name: ME.name, role: 'owner' },
      { user_id: '00000000-0000-4000-8000-0000000000b3', email: 'femi@karmagroups.example', name: 'Femi Adeyemi', role: 'developer' },
      { user_id: '00000000-0000-4000-8000-0000000000b4', email: 'tunde@karmagroups.example', name: 'Tunde Bello', role: 'developer' },
    ]),
  ),
  http.get('/api/files/:id/download/', () =>
    HttpResponse.json({
      url:
        'data:image/svg+xml;utf8,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#e5e7eb"/><text x="320" y="180" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#374151">Sample evidence</text></svg>',
        ),
    }),
  ),
  http.get('/api/shared/:token/', async () => {
    await wait()
    return HttpResponse.json(sharedReport())
  }),
  ...(() => {
    const staffOrgs = [
      {
        id: ORG.id,
        name: ORG.name,
        slug: ORG.slug,
        plan_tier: 'design_partner',
        ai_allowance: 2000,
        ai_enabled: true,
        storage_limit_bytes: null,
        effective_storage_limit_bytes: 10 * 1024 ** 3,
        is_comped: true,
        suspended_at: null,
        deleted_at: null,
        days_until_purge: null,
        created_at: daysAgo(45),
        member_count: 6,
        project_count: 3,
        mtd_cost_usd: '0.420000',
        mtd_tokens_in: 120000,
        mtd_tokens_out: 22000,
        mtd_calls: 7,
        mtd_failed_calls: 0,
        storage_bytes: 48 * 1024 ** 2,
      },
    ]
    const staffJobs = [
      {
        id: '00000000-0000-4000-8000-00000000j001',
        org_id: ORG.id,
        org_slug: ORG.slug,
        org_name: ORG.name,
        kind: 'draft_requirements',
        state: 'dead',
        error: 'ProviderUnavailable',
        attempts: 3,
        created_at: daysAgo(1),
        started_at: daysAgo(1),
        finished_at: daysAgo(1),
      },
    ]
    const staffUsers = [
      {
        id: ME.id,
        email: ME.email,
        name: ME.name,
        auth_provider: 'email',
        is_active: true,
        is_staff: true,
        is_superuser: true,
        mfa_enabled: true,
        email_delivery_blocked_address: '',
        email_delivery_issue: '',
        email_delivery_issue_at: null,
        created_at: daysAgo(60),
        memberships: [{ org_id: ORG.id, org_slug: ORG.slug, org_name: ORG.name, role: 'owner', status: 'active' }],
      },
    ]
    const staffAudit = [
      {
        id: '00000000-0000-4000-8000-00000000a001',
        actor_email: ME.email,
        action: 'staff.org.onboarded',
        target_type: 'core.organisation',
        target_id: ORG.id,
        target_org_id: ORG.id,
        reason: 'Design partner onboarding DPA-2026-01',
        before: {},
        after: { plan_tier: 'design_partner' },
        at: daysAgo(2),
      },
    ]
    const staffOnly = () => (!mockIsStaff() ? notFound() : null)
    const betaRequest = (n: number, request: Partial<StaffBetaApplication>): StaffBetaApplication => ({
      id: `00000000-0000-4000-8000-0000000000b${n}`,
      name: '',
      email: '',
      company: '',
      team_type: 'agency',
      note: '',
      status: 'waiting',
      created_at: daysAgo(6 - n),
      decided_at: null,
      decided_by_email: null,
      organisation: null,
      ...request,
    })
    const betaRequests = [
      betaRequest(1, {
        name: 'Ada Tester',
        email: 'ada@agency.example',
        company: 'Agency Example',
        note: 'We track bugs in a spreadsheet and a chat thread, and lose track of retests before each release.',
      }),
      betaRequest(2, {
        name: 'Kenji Mori',
        email: 'kenji@harbourlabs.example',
        company: 'Harbour Labs',
        team_type: 'in_house',
      }),
      betaRequest(3, {
        name: 'Sofia Lindqvist',
        email: 'sofia@nordpay.example',
        company: 'Nordpay',
        team_type: 'in_house',
        note: 'Two product teams, one tester.',
      }),
      betaRequest(4, {
        name: 'Tom Reyes',
        email: 'tom@oldfield.example',
        company: 'Oldfield Studio',
        status: 'accepted',
        decided_at: daysAgo(40),
        decided_by_email: ME.email,
        organisation: {
          id: '00000000-0000-4000-8000-0000000000c4',
          name: 'Oldfield Studio',
          slug: 'oldfield-studio',
          owner_joined: false,
          deleted: true,
        },
      }),
    ]
    const decided = (request: StaffBetaApplication, status: StaffBetaApplication['status']) => {
      request.status = status
      request.decided_at = status === 'waiting' ? null : new Date().toISOString()
      request.decided_by_email = status === 'waiting' ? null : ME.email
      return HttpResponse.json(request)
    }
    const refused = (detail: string, code: string) => HttpResponse.json({ detail, code }, { status: 409 })
    return [
      http.get('/api/staff/beta-applications/', ({ request }) => {
        const denied = staffOnly()
        if (denied) return denied
        const status = new URL(request.url).searchParams.get('status') ?? 'waiting'
        const count = (s: string) => betaRequests.filter((r) => r.status === s).length
        return HttpResponse.json({
          counts: { waiting: count('waiting'), accepted: count('accepted'), declined: count('declined') },
          results: betaRequests.filter((r) => r.status === status),
        })
      }),
      http.post('/api/staff/beta-applications/:id/:action/', async ({ params, request }) => {
        const denied = staffOnly()
        if (denied) return denied
        const found = betaRequests.find((r) => r.id === params.id)
        if (!found) return notFound()
        const body = (await request.json()) as { name?: string; slug?: string; reason: string }
        if (body.reason.trim().length < 10) {
          return HttpResponse.json(
            { reason: ['Provide an operational reason of at least 10 characters.'] },
            { status: 400 },
          )
        }
        if (params.action === 'resend-invite') return new HttpResponse(null, { status: 204 })
        if (params.action === 'reopen') {
          found.organisation = null
          return decided(found, 'waiting')
        }
        if (params.action === 'decline') return decided(found, 'declined')
        // Harbour Labs stands in for a request that a colleague decided a moment ago.
        if (found.company === 'Harbour Labs') decided(found, 'declined')
        if (found.status !== 'waiting') {
          return refused('Someone has already decided on this request.', 'already_decided')
        }
        found.organisation = {
          id: crypto.randomUUID(),
          name: body.name ?? found.company,
          slug: body.slug || 'agency-example',
          owner_joined: false,
          deleted: false,
        }
        return decided(found, 'accepted')
      }),
      http.get('/api/staff/overview/', () => {
        const denied = staffOnly()
        if (denied) return denied
        return HttpResponse.json({
          active_orgs: 1,
          suspended_orgs: 0,
          deleted_orgs: 0,
          total_users: 1,
          blocked_email_users: 0,
          dead_jobs: staffJobs.filter((j) => j.state === 'dead').length,
          failed_jobs: 0,
          mtd_ai_cost_usd: '0.420000',
          mtd_ai_calls: 7,
          last_rollup_at: new Date().toISOString(),
          rollup_stale: false,
          last_purge_at: daysAgo(1),
          last_backup_restore_at: daysAgo(5),
          waiting_beta_applications: betaRequests.filter((r) => r.status === 'waiting').length,
          staff_actions_24h: 1,
          cross_org_404_probes_24h: 0,
          login_lockouts_24h: 0,
          rls_errors_24h: 0,
          ai_cap_alerts: [
            { org_id: ORG.id, slug: ORG.slug, name: ORG.name, used_credits: 1720, allowance: 2000, pct_used: 86 },
          ],
          operational_alerts: [
            {
              code: 'dead_jobs',
              severity: 'warn',
              title: 'Background jobs failed',
              count: 1,
              detail: 'Open Jobs to see why, and retry them.',
            },
          ],
        })
      }),
      http.get('/api/staff/orgs/', () => staffOnly() ?? HttpResponse.json(staffOrgs)),
      http.post('/api/staff/orgs/', async ({ request }) => {
        const denied = staffOnly()
        if (denied) return denied
        const body = (await request.json()) as Record<string, any>
        const created = { ...staffOrgs[0], id: crypto.randomUUID(), name: body.name, slug: body.slug || 'beta-org' }
        staffOrgs.unshift(created)
        return HttpResponse.json(created, { status: 201 })
      }),
      http.patch('/api/staff/orgs/:id/', async ({ params, request }) => {
        const denied = staffOnly()
        if (denied) return denied
        const found = staffOrgs.find((o) => o.id === params.id)
        if (!found) return notFound()
        const body = (await request.json()) as { suspended?: boolean; confirm_slug?: string }
        if (typeof body.suspended === 'boolean' && body.suspended !== Boolean(found.suspended_at)) {
          if ((body.confirm_slug ?? '').trim().toLowerCase() !== found.slug) {
            return HttpResponse.json(
              { detail: 'Organisation slug confirmation did not match.', code: 'slug_mismatch' },
              { status: 400 },
            )
          }
          ;(found as { suspended_at: string | null }).suspended_at = body.suspended ? new Date().toISOString() : null
        }
        return HttpResponse.json(found)
      }),
      http.post('/api/staff/orgs/:id/owner-invite/', () => staffOnly() ?? new HttpResponse(null, { status: 204 })),
      http.get('/api/staff/orgs/:id/ai-controls/', ({ params }) => {
        const denied = staffOnly()
        if (denied) return denied
        const found = staffOrgs.find((o) => o.id === params.id) ?? staffOrgs[0]
        return HttpResponse.json({
          org_id: found.id,
          slug: found.slug,
          name: found.name,
          ai_enabled: found.ai_enabled,
          ai_allowance: found.ai_allowance,
          used_credits: 142,
          mtd_cost_usd: found.mtd_cost_usd,
          by_feature: [
            { feature: 'draft_requirements', calls: 4, failed: 0, tokens_in: 68000, tokens_out: 14000, cost_usd: '0.250000' },
          ],
        })
      }),
      http.patch('/api/staff/orgs/:id/ai-controls/', async ({ params, request }) => {
        const denied = staffOnly()
        if (denied) return denied
        const found = staffOrgs.find((o) => o.id === params.id) ?? staffOrgs[0]
        const body = (await request.json()) as { ai_enabled?: boolean; ai_allowance?: number }
        if (typeof body.ai_enabled === 'boolean') found.ai_enabled = body.ai_enabled
        if (typeof body.ai_allowance === 'number') found.ai_allowance = body.ai_allowance
        return HttpResponse.json({
          org_id: found.id,
          slug: found.slug,
          name: found.name,
          ai_enabled: found.ai_enabled,
          ai_allowance: found.ai_allowance,
          used_credits: 142,
          mtd_cost_usd: found.mtd_cost_usd,
          by_feature: [],
        })
      }),
      http.get('/api/staff/orgs/:id/flags/', ({ params }) => {
        const denied = staffOnly()
        if (denied) return denied
        const found = staffOrgs.find((o) => o.id === params.id) ?? staffOrgs[0]
        return HttpResponse.json({
          org_id: found.id,
          slug: found.slug,
          deployment_defaults: ['plan', 'tc', 'run', 'def', 'inb', 'rpt'],
          overrides: {},
          effective: ['plan', 'tc', 'run', 'def', 'inb', 'rpt'],
        })
      }),
      http.put('/api/staff/orgs/:id/flags/', async ({ params, request }) => {
        const denied = staffOnly()
        if (denied) return denied
        const found = staffOrgs.find((o) => o.id === params.id) ?? staffOrgs[0]
        const body = (await request.json()) as { overrides: Record<string, boolean | null> }
        return HttpResponse.json({
          org_id: found.id,
          slug: found.slug,
          deployment_defaults: ['plan', 'tc', 'run', 'def', 'inb', 'rpt'],
          overrides: body.overrides ?? {},
          effective: ['plan', 'tc', 'run', 'def', 'inb', 'rpt'],
        })
      }),
      http.get('/api/staff/jobs/', () => staffOnly() ?? HttpResponse.json(staffJobs)),
      http.post('/api/staff/jobs/:id/rerun/', ({ params }) => {
        const denied = staffOnly()
        if (denied) return denied
        const job = staffJobs.find((j) => j.id === params.id)
        if (!job) return notFound()
        job.state = 'queued'
        job.attempts = 0
        job.error = ''
        return HttpResponse.json(job, { status: 202 })
      }),
      http.get('/api/staff/users/', () => staffOnly() ?? HttpResponse.json(staffUsers)),
      http.get('/api/staff/audit/', () => staffOnly() ?? HttpResponse.json(staffAudit)),
      http.get('/api/staff/access-review/', () =>
        staffOnly() ??
        HttpResponse.json([
          {
            id: ME.id,
            email: ME.email,
            name: ME.name,
            is_active: true,
            is_superuser: true,
            staff_roles: ['superadmin'],
            mfa_enabled: true,
            last_login: daysAgo(0),
            actions_90d: 1,
          },
        ]),
      ),
      http.get('/api/staff/compliance/', () =>
        staffOnly() ??
        HttpResponse.json({
          soft_deleted_orgs: [
            {
              ...staffOrgs[0],
              id: '00000000-0000-4000-8000-0000000000d1',
              name: 'Old Pilot',
              slug: 'old-pilot',
              deleted_at: daysAgo(12),
              days_until_purge: 18,
            },
          ],
          inactive_users: 0,
          deleted_accounts: 0,
          org_exports_30d: 1,
          recent_org_exports: [
            { org_id: ORG.id, org_name: ORG.name, org_slug: ORG.slug, exported_at: daysAgo(3) },
          ],
          recent_compliance_events: staffAudit,
        }),
      ),
      http.post('/api/staff/ops/backup-drill/', () =>
        staffOnly() ?? HttpResponse.json(staffAudit[0], { status: 201 }),
      ),
    ]
  })(),
]
