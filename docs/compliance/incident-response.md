# Incident Response Runbook (`M9-10`)

> Grounded in `Greenlit Security and Tenancy Design.md` (§9) and Greenlit Staff Portal controls (`/staff/*`).

## Roles & Escalation

| Role | Assignee (Beta) | Contact |
| --- | --- | --- |
| Incident Lead | Obioma Ezeocha (Founder) | `[security@greenlit...]` |
| Technical Lead | `[Lead Engineer]` | `[oncall@...]` |
| Customer Contact | Obioma Ezeocha (Founder) | `[support@...]` |

## Detection Triggers

Operational and security signals surface in `/staff` **Platform overview**, Sentry, and infrastructure monitoring (`docker/production/check-beat.sh`):

1. **RLS errors (`rls_error_24h > 0`)**: Any query executed without active `app.org_id` scope — **Severity: Critical (P0)**.
2. **Cross-org probing (`cross_org_404_probes_24h >= 10`)**: Repeated rejected `X-Org` requests — **Severity: High (P1)**.
3. **Sign-in lockouts (`login_lockouts_24h >= 10`)**: Brute-force or credential stuffing bursts — **Severity: Medium/High (P1/P2)**.
4. **Anomalous downloads/exports or job/AI abuse**: Spike in `AiCall` spend (`>= 80%`/`100%` alerts) or unexpected export events.

## 72-Hour Response Protocol

### 1. Contain (0–2 hours)

- **Compromised user account:** Open `/staff/users`, locate the user, execute **End all sessions**, and deactivate `is_active` if needed (audit reason required).
- **Suspicious or abusive organisation:** Open `/staff/orgs`, use **Suspend organisation** (requires typing org slug + reason), and/or flip the **AI Kill Switch** at `/staff/ai`.
- **Platform-wide bug or RLS regression:** Disable the affected module flag or take the API into maintenance while rolling back via `git checkout <good-commit>` (see `docs/deploy.md` §5).
- **Leaked credential / key:** Rotate `DJANGO_SECRET_KEY`, `FIELD_ENCRYPTION_KEYS` (keeping old key temporarily during re-encryption), Brevo/Gemini API keys, or DB passwords immediately.

### 2. Assess (2–24 hours)

- Determine affected organisations and scope using `/staff/audit` (CSV export available), per-tenant `AuditEvent` counts, Sentry error IDs, and DB/proxy logs — without viewing unnecessary customer document contents.
- Preserve logs and database snapshots before clean-up.

### 3. Notify (24–72 hours)

- Notify affected organisation owners without undue delay.
- Where personal data is impacted, confirm statutory reporting deadlines with counsel (**72 hours** under NDPA 2023 and GDPR for applicable notifiable breaches).

### 4. Fix, Verify & Close (Post-Incident)

- Fix root cause, add a regression test in `tests/isolation/`, `tests/security/`, or `tests/permissions/` that fails on the prior bug, deploy via CI, and publish a concise post-incident summary to affected customers.
