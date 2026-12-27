# Beta Requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff review, accept and decline beta applications on one page, and acceptance is the only way into the private beta.

**Architecture:** Decision columns on `staff.BetaApplication`, a new service module that wraps the existing `onboard_beta_org`, five staff endpoints, one React page. A setting closes self-serve organisation creation.

**Tech Stack:** Django 6.1, DRF, PostgreSQL, pytest; React, TanStack Query, MSW, Playwright.

**Spec:** [2026-12-27-beta-requests-design.md](../specs/2026-12-27-beta-requests-design.md)

## Global Constraints

- Every beta endpoint uses `requires_staff(StaffAction.MANAGE_ORGS)`. Non-staff get 404; `billing` and `readonly` get 403.
- The app role gets column-level `UPDATE` only, on the four decision columns. No table-level `UPDATE`.
- No applicant name, email or note in `StaffAuditEvent` or logs.
- The organisation column is named `target_org_id`, never `org_id` (decision 016).
- Backend commands run from `api/` with `DATABASE_URL` set to the owner role. API changes need `pnpm gen:api`, committing `api/openapi.yaml` and `web/src/api/schema.d.ts`.
- Reasons are at least 10 characters (reuse `ReasonSerializer`).

## Review Focus

1. Two staff accept the same request together: one organisation, the second gets 409. (Task 2)
2. The company's address is already taken: 409, and the request is still waiting. (Task 2)
3. The email provider is down on accept: the acceptance stands, the answer is not a 500, and staff can send again. (Task 2)
4. The accepted organisation was later deleted or purged: the list still loads, and sending again is refused. (Task 2)
5. An invited owner signs up before opening their link, while invite-only is on: they are told to open the invitation, not just sent to apply. (Task 5)

---

### Task 1: Decision columns

**Files:**
- Modify: `api/apps/staff/models.py`, `api/apps/staff/admin.py`
- Create: `api/apps/staff/migrations/0003_beta_application_decision.py`
- Test: `api/apps/staff/tests/test_beta.py`

**Interfaces:**
- Produces: `BetaStatus(TextChoices)`: `WAITING="waiting"`, `ACCEPTED="accepted"`, `DECLINED="declined"`. On `BetaApplication`: `status` (max_length 16, default waiting, indexed), `decided_at` (nullable datetime), `decided_by` (nullable FK to user, `PROTECT`, `related_name="+"`), `target_org_id` (nullable UUID).

- [ ] **Step 1: Write the failing test** in `test_beta.py`. Keep the existing table-level grant test unchanged; it must still pass.

```python
def test_the_app_role_may_update_only_the_decision_columns():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name = 'staff_betaapplication' "
            "AND has_column_privilege('greenlit_app', 'staff_betaapplication', column_name, 'UPDATE')"
        )
        assert {row[0] for row in cursor.fetchall()} == {
            "status", "decided_at", "decided_by_id", "target_org_id"
        }


def test_a_new_application_is_waiting():
    send()
    assert BetaApplication.objects.get().status == "waiting"
```

- [ ] **Step 2:** Run `pytest apps/staff/tests/test_beta.py -v`. Expected: both new tests FAIL.
- [ ] **Step 3:** Add the enum and fields; update the model docstring to say staff read it in the portal too. Migration depends on `("staff", "0002_beta_application")`, adds the fields, then `RunSQL`: `GRANT UPDATE (status, decided_at, decided_by_id, target_org_id) ON "staff_betaapplication" TO {APP_ROLE};`, reversed by the matching `REVOKE UPDATE (...)`.
- [ ] **Step 4:** In admin, add `status` to `list_display` and `list_filter`, and all four fields to `readonly_fields`. It stays read and delete only.
- [ ] **Step 5:** Run the same tests plus `../tests/security/test_app_role_privileges.py`, and `python manage.py makemigrations --check`. Expected: PASS, "No changes detected".
- [ ] **Step 6: Commit** `Record a decision on each beta application`.

### Task 2: Decision services

**Files:**
- Create: `api/apps/staff/services/beta_requests.py`
- Modify: `api/apps/staff/services/onboarding.py`, `api/apps/staff/services/__init__.py`
- Test: `api/apps/staff/tests/test_beta_requests.py`

**Interfaces:**
- Consumes: Task 1 fields; `list_organisations()`; `ServiceError(message, code=...)`.
- Produces:
  - `onboard_beta_org(..., record_email: bool = True)` and `send_owner_invite(..., record_email: bool = True)`. When false, `owner_email` / `email` is left out of the `StaffAuditEvent`.
  - `list_beta_applications(status: str) -> dict`: `{"counts": {"waiting", "accepted", "declined"}, "results": [...]}`. Each result: `id, name, email, company, team_type, note, status, created_at, decided_at, decided_by_email, organisation`. `organisation` is null or `{id, name, slug, owner_joined, deleted}`. Waiting is oldest first, the others newest decision first; at most 200.
  - `accept_beta_application(actor, application_id: UUID, *, name, slug, plan_tier, ai_allowance, enabled_module_flags, reason) -> dict`
  - `decline_beta_application(actor, application_id, *, reason) -> dict`
  - `reopen_beta_application(actor, application_id, *, reason) -> dict`
  - `resend_beta_invite(actor, application_id, *, reason) -> None`
  - The three that return a dict return one result, as in the list.
  - Error codes: `not_found`, `already_decided`, `not_declined`, `not_accepted`, `owner_joined`, and `slug_taken` passed through.
  - Audit actions, `target_type` `staff.betaapplication`: `staff.beta.accepted` (with `target_org_id`), `staff.beta.declined`, `staff.beta.reopened`, `staff.beta.invite_resent`.

- [ ] **Step 1: Write the failing tests.** Reuse `make_staff_user` and `as_app_role` from `test_staff_api.py`, and run every service call as the app role.

```python
def test_accept_creates_the_org_invites_the_applicant_and_marks_the_request
    # result["status"] == "accepted"; result["organisation"]["slug"] == "agency-example"
    # result["organisation"]["owner_joined"] is False; decided_by_email == ops email
    # mail.outbox[0].to == ["ada@agency.example"]  (django_capture_on_commit_callbacks)

def test_accepting_twice_is_refused_and_makes_one_org
    # second call: ServiceError code "already_decided"; OrgRegistry count == 1

def test_a_taken_address_leaves_the_request_waiting
    # code "slug_taken"; status still "waiting"; no StaffAuditEvent; mail.outbox == []

def test_a_failed_email_keeps_the_acceptance_and_logs_no_address(caplog)
    # patch onboarding.send_transactional_email to raise RuntimeError("ada@agency.example")
    # running the commit callbacks raises nothing; status "accepted"
    # "ada@agency.example" not in caplog.text; the invitation ID is in caplog.text

def test_decline_then_reopen
    # "declined", then "waiting" with decided_at, decided_by None; mail.outbox == []
    # reopening a waiting request: "not_declined"; declining an accepted one: "already_decided"

def test_resend_replaces_the_invitation
    # two emails; the first token no longer accepts, the second does
    # after the owner joins: code "owner_joined"; on a waiting request: "not_accepted"

def test_a_purged_org_does_not_break_the_list
    # set target_org_id to a random UUID: organisation is None; resend: "not_found"

def test_the_staff_log_never_names_the_applicant
    # after accept, resend, decline, reopen: neither "ada@agency.example" nor "Ada Tester"
    # appears in any StaffAuditEvent before, after or reason
```

Add one with `@pytest.mark.django_db(transaction=True)`: `test_two_people_accepting_at_once_make_one_org`, using two threads and a `threading.Barrier`; one succeeds, one gets `already_decided`, `OrgRegistry` count is 1. Close each thread's connection. It runs as the owner role, since `SET LOCAL ROLE` does not cross connections.

- [ ] **Step 2:** Run `pytest apps/staff/tests/test_beta_requests.py -v`. Expected: FAIL on import.
- [ ] **Step 3:** In `onboarding.py`, add `record_email`, and wrap the `on_commit` send in a helper that catches `Exception` and logs only the invitation ID and the exception class name. Never pass `exc_info`: provider errors can include the address.
- [ ] **Step 4:** Implement `beta_requests.py`. Each change runs in `transaction.atomic()` and loads the row with `select_for_update()` before checking its status. Accept passes the application's own email and `record_email=False`. Get organisations from one `list_organisations()` call mapped by ID; `owner_joined` is `member_count > 0`, `deleted` is `deleted_at is not None`. Resend is refused with `not_found` when the organisation is missing or deleted.
- [ ] **Step 5:** Run the new tests and `test_staff_api.py`. Expected: PASS.
- [ ] **Step 6: Commit** `Accept, decline and re-invite beta applicants`.

### Task 3: Staff endpoints

**Files:**
- Modify: `api/apps/staff/serializers.py`, `api/apps/staff/views.py`, `api/config/urls.py`, `api/apps/staff/services/overview.py`
- Regenerate: `api/openapi.yaml`, `web/src/api/schema.d.ts`
- Test: `api/apps/staff/tests/test_beta_requests.py`

**Interfaces:**
- Consumes: Task 2 services.
- Produces:

| Method and path | Body | Success |
|---|---|---|
| `GET /api/staff/beta-applications/?status=waiting` | | 200 `StaffBetaApplicationList` |
| `POST /api/staff/beta-applications/<uuid>/accept/` | `StaffBetaAccept` | 200 `StaffBetaApplication` |
| `POST .../<uuid>/decline/` | `Reason` | 200 `StaffBetaApplication` |
| `POST .../<uuid>/reopen/` | `Reason` | 200 `StaffBetaApplication` |
| `POST .../<uuid>/resend-invite/` | `Reason` | 204 |

`StaffBetaAccept` has the fields of `StaffOrgCreateSerializer` without `owner_email`; make it the parent class so the two cannot drift. An unknown `status` is a 400. `StaffOverviewSerializer` gains `waiting_beta_applications: int`.

- [ ] **Step 1: Write the failing tests.**

```python
def test_only_ops_and_superadmin_reach_beta_requests
    # each of the five routes: anonymous 404, tenant user 404, readonly 403, billing 403
    # list: ops 200, superadmin 200

def test_accept_over_the_api
    # 200, status "accepted"; again: 409 with code "already_decided"
    # sending "owner_email": "other@x.example" changes nothing: the mail goes to the applicant

def test_a_short_reason_is_refused            # 400 on accept, decline, reopen, resend-invite
def test_an_unknown_request_is_404
def test_an_unknown_status_filter_is_400
def test_the_overview_counts_waiting_requests  # readonly sees waiting_beta_applications == 1
```

- [ ] **Step 2:** Run them. Expected: FAIL with 404s.
- [ ] **Step 3:** Implement. Add `already_decided`, `not_declined`, `not_accepted` and `owner_joined` to the 409 codes in `_error_response`.
- [ ] **Step 4:** Run `pytest apps/staff ../tests/security ../tests/isolation`. Expected: PASS, including the route checks in `tests/support.py`.
- [ ] **Step 5:** Run `pnpm gen:api` from `web/`.
- [ ] **Step 6: Commit** `Add staff endpoints for beta requests`.

### Task 4: Beta requests page

**Files:**
- Create: `web/src/features/staff/StaffBetaPage.tsx`, `web/src/features/staff/OnboardOrgFields.tsx`, `web/e2e/staff-beta.spec.ts`
- Modify: `web/src/api/staffQueries.ts`, `web/src/app/lazyPages.ts`, `web/src/app/router.tsx`, `StaffShell.tsx`, `StaffOverviewPage.tsx`, `StaffOrgsPage.tsx`, `web/src/mocks/handlers.ts`, `web/e2e/a11y.spec.ts`, `web/package.json`

**Interfaces:**
- Consumes: Task 3 routes and schema types.
- Produces: hooks `useBetaApplications(status)`, `useAcceptBetaApplication(id)`, `useDeclineBetaApplication(id)`, `useReopenBetaApplication(id)`, `useResendBetaInvite(id)`; each mutation invalidates `['staff']`, on failure too, so a request someone else decided refreshes. `OnboardOrgFields` holds the name, slug, plan, credits and module inputs now inside `OnboardOrgDialog`, and both dialogs use it.

Exact copy:
- Nav and title: `Beta requests`. Tabs: `Waiting`, `Accepted`, `Declined`, each with its count.
- Empty: `No requests are waiting.`, `No requests accepted yet.`, `No requests declined.`
- Accept button in the dialog: `Create & send invitation`.
- After accepting: `{organisation} is set up and the invitation is on its way to {email}. If it doesn't arrive, send it again from Accepted.`
- Accepted rows: `Owner joined` or `Invitation sent`; if the organisation is gone, `Organisation deleted`.
- Under the reason field: `Kept permanently. Don't include names or email addresses.`

- [ ] **Step 1: Write the failing browser test** `staff-beta.spec.ts` against the mock server, with `greenlit.mock.staff` set as in `a11y.spec.ts`:
  - `accepting a request moves it to Accepted`: the dialog opens with the company filled in and the email as text, not an input; after confirming, the notice shows and the counts change.
  - `declining needs a reason and can be undone`.
  - `a request someone else decided shows the error and refreshes`: the mock answers 409 for one seeded request; the server's message is visible.
- [ ] **Step 2:** Add the mock routes with three waiting requests, `waiting_beta_applications` in the mock overview, `/staff/beta` in `DEMO_ROUTES` and `STAFF_ROUTES`, and the new spec to the `e2e` script. Run `playwright test e2e/staff-beta.spec.ts`. Expected: FAIL, page missing.
- [ ] **Step 3:** Move the shared inputs into `OnboardOrgFields` with no visible change to the Organisations page.
- [ ] **Step 4:** Build the page from the existing `staff-table`, `Dialog`, `ReasonField`, `MutationError` and `StatusBanner`. Show the nav item only when `canMutate('orgs')`; a `billing` or `readonly` visitor to the URL sees `NotFound`. Add the overview tile, linked to the page only for people who can open it.
- [ ] **Step 5:** Run lint, typecheck, build and the `e2e` script. Expected: PASS.
- [ ] **Step 6: Commit** `Add the beta requests page to the staff portal`.

### Task 5: Invite-only

**Files:**
- Modify: `api/config/settings/base.py`, `api/config/settings/production.py`, `api/apps/core/views_orgs.py`, `api/apps/core/views.py`, `web/src/features/orgs/OrgPages.tsx`, `web/src/mocks/fixtures.ts`
- Regenerate: `api/openapi.yaml`, `web/src/api/schema.d.ts`
- Test: `api/apps/core/tests/test_orgs_api.py`, `web/e2e/staff-beta.spec.ts`

**Interfaces:**
- Produces: `settings.BETA_INVITE_ONLY`: `env.bool("BETA_INVITE_ONLY", default=False)` in base and `default=True` in production. `MeSerializer.can_create_org: bool`, equal to `not settings.BETA_INVITE_ONLY`.

- [ ] **Step 1: Write the failing tests.**

```python
def test_invite_only_refuses_self_serve_organisations(settings)
    # BETA_INVITE_ONLY = True: POST /api/orgs/ is 403, code "invite_only", no OrgRegistry row
    # /api/me/ has can_create_org False; with the setting off: 201 and True

def test_invite_only_refuses_staff_too(settings)

def test_an_invited_owner_still_joins_when_invite_only(settings)
    # accept a beta application, sign up as the applicant, accept the token: 200, role "owner"

def test_production_is_invite_only_by_default
    # load production settings the way apps/core/tests/test_railway_runtime.py does
```

- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Check the setting in the `create_organisation` view, not the service, so seeds and tests that call the service are unaffected. Answer: `{"detail": "Greenlit is in private beta. Apply at /beta and we'll invite you.", "code": "invite_only"}`.
- [ ] **Step 4:** In `Welcome`, when `can_create_org` is false, show no form. Title: `Greenlit is in private beta`. Lead: `If we invited you, open the link in your invitation email. If not, apply and we'll email you if the beta fits your team.` Button: `Apply for the beta`, to `/beta`. Keep the sign-out footer. Add a browser test for it, with a mock flag set the same way as `greenlit.mock.staff`.
- [ ] **Step 5:** Run `pnpm gen:api`, the core and staff tests, and the `e2e` script. Expected: PASS.
- [ ] **Step 6: Commit** `Close self-serve organisations during the private beta`.

### Task 6: Docs and final check

**Files:**
- Modify: `docs/staff-access.md`, `docs/decisions/016-staff-tables-outside-rls.md`, `docs/deploy.md`, `LAUNCH-TASKS.md`

- [ ] **Step 1:** `staff-access.md`: add beta requests to the `ops` role, and that the first superadmin sets up their own organisation in the portal while invite-only is on. `016`: note the third staff table, which holds contact details. `deploy.md`: add `BETA_INVITE_ONLY`. `LAUNCH-TASKS.md`: update the Beta page line, and add turning `BETA_INVITE_ONLY` off to F4.
- [ ] **Step 2:** Run at the same time: `ruff check . && ruff format --check . && mypy apps config`; the full `pytest`; front-end lint, typecheck, build and `e2e`. Expected: all PASS.
- [ ] **Step 3: Commit** `Document beta requests and invite-only`.

## Rollout

1. Before merging, sign up on the live site and grant yourself `superadmin`: once this is live, a new account cannot create its own organisation.
2. Merging runs the migration, which only adds columns; existing applications become "waiting".
3. Accept one request that uses your own email address, to prove the live invitation arrives, before inviting anyone else.
4. To undo invite-only without a deploy of new code, set `BETA_INVITE_ONLY=false` on the API service.
