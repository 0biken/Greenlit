# Beta requests: design

State: approved in conversation on 2026-12-27.

## Why

Staff read beta applications in Django admin, then retype them into the staff portal to create an organisation. Nothing records who was accepted. Approval also controls nothing: anyone can sign up and create an organisation, although the business plan calls the private beta invite-only.

**Goal:** run the whole beta intake from one screen, and make acceptance the only way in.

## What staff see

A **Beta requests** page at `/staff/beta`, with three tabs and their counts: Waiting, Accepted, Declined. Each request shows name, email, company, team type, date and note.

- **Accept** opens the onboarding form filled in with the company, plan `design_partner`, 2,000 AI credits and every module on. The applicant's email is shown but cannot be edited. Confirming creates the organisation, sends the owner invitation and marks the request accepted, all or nothing. If two people accept at once, one organisation is created and the other person is told it was already decided.
- **Accepted** requests show their organisation and whether the owner has joined. Until the owner joins, **Send invitation again** is available, because invitations last 7 days and emails can fail.
- **Decline** needs a reason and sends no email. **Move back to waiting** undoes it.
- The staff overview shows how many requests are waiting.

Only `superadmin` and `ops` can open the page or its API: it holds personal contact details. The overview count is visible to every staff role.

## Invite-only

A setting, `BETA_INVITE_ONLY`: off for development and tests, **on in production unless turned off**. While on, `POST /api/orgs/` is refused for everyone, staff included; staff create organisations in the portal. Someone signed in with no organisation sees that Greenlit is in private beta, with a link to `/beta`, instead of the create form. Existing organisations and all invitations keep working. Set it to `false` at public launch.

## Records and privacy

- Every decision is written to the staff audit log against the request's ID. The applicant's name and email are never written there, because that log is permanent and the privacy page promises deletion. The organisation's name is recorded, as it is today.
- Deleting an application stays in Django admin and works in any state.
- A failed invitation email is logged by invitation ID only.

## Approaches considered

1. **A status on each request (chosen).** The app may update only the decision columns, so what the applicant wrote still cannot be changed.
2. **A separate decisions table.** Keeps applications insert-only, but every list needs a join, for no gain at this size.
3. **A button that only opens the existing form.** Cheapest, but the request would still not know it was accepted.

Accepting reuses the existing `onboard_beta_org`, so there is one way to provision an organisation.

## Not included

Email alerts for new requests, a rejection email, editing an application, bulk actions.
