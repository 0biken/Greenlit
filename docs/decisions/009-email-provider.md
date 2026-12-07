# 009. Email provider: Brevo

State: accepted (2026-11-27)

## Context

Greenlit sends invitations, verification and recovery links, lockout alerts, reminders, critical alerts and the daily digest (M6-05 to M6-07, SEC §3). Emails carry names, addresses and item titles only, never document contents (SEC "Vendors and compliance roadmap"). Bounces must be handled so reminders don't silently fail. Production has no email backend configured yet.

## Options

1. Brevo.
2. Postmark.
3. Resend.
4. Amazon SES.

## Decision

Brevo, transactional email only.

- Send through Brevo's transactional API using django-anymail's Brevo backend, set in `config/settings/production.py` with the API key from the secrets manager. Local development keeps the console backend.
- Handle bounces, blocks and spam complaints through Brevo's webhook into an endpoint that marks the address undeliverable. Owners and admins see a warning in Settings when a member's reminders can't be delivered. The endpoint gets a permission-table row and the isolation suite (CLAUDE.md rules).
- Use transactional sending only. Brevo's marketing contact lists are not used for customer users, so no customer data sits in marketing tools.
- Turn off open and click tracking for product emails, so links aren't rewritten through a tracking domain.
- Set up SPF, DKIM and DMARC on the sending domain before beta (LAUNCH-TASKS C4).
- Add Brevo to the sub-processor list (SEC "Vendors and compliance roadmap") with its data location, and sign its data processing agreement.

## Implementation and owner handoff

The application uses django-anymail in production; local development keeps Django's console
backend. Email messages include both escaped HTML and plain-text alternatives. Anymail's tracking
webhook records only a normalized permanent delivery issue against the matching current account
address. Owners and admins see a warning in the organisation member list; retryable reminder
emails are skipped for an address already reported as undeliverable.

Before enabling production email, the owner must configure `BREVO_API_KEY`,
`BREVO_WEBHOOK_SECRET` (a randomly generated `username:password` pair), and `DEFAULT_FROM_EMAIL`
in the production secrets manager before enabling email. Without the webhook secret the public
tracking route is not registered. Configure Brevo's transactional tracking webhook to call
`https://<username>:<password>@<api-host>/anymail/brevo/tracking/` and select bounce, rejection,
and complaint events. Disable open and click tracking in Brevo's account settings; its API does
not expose per-message tracking controls. Complete the sender-domain SPF, DKIM, and DMARC records
before sending to customers.

## Revisit when

Delivery rates to major inboxes are poor, or volume makes another provider much cheaper.
