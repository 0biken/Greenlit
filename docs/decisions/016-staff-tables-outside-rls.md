# 016. Two per-organisation staff tables sit outside row-level security (AP-07, AP-08)

State: accepted (2026-12-15).

## Context

Every tenant table carries `org_id` with forced row-level security (decision 004). The admin portal needs two tables that hold one row per organisation but are read across all organisations at once by operators:

- `staff.OrgUsageRollup`: monthly AI usage and cost per organisation (AP-07).
- `staff.OrgFeatureFlag`: per-organisation feature flag overrides (AP-08).

Putting them under RLS would mean opening an `org_scope` per organisation for every overview page.

## Decision

**Both tables key the organisation by `target_org_id`, not `org_id`, and are not RLS tables.** They hold metadata only: counts, costs and flag names, never customer content.

**Only the staff app and `apps/core/flags.py` may read them.** The flag resolver reads one organisation's overrides by that organisation's own ID. `tests/security/test_staff_only_tables.py` fails the build if any other module imports either model.

## Consequences

- Code running as the app role can read every organisation's usage and flags. The import test stops a mistake, not a compromised app.
- The RLS guard test does not cover these tables, because it looks for `org_id`.
- If either table ever needs customer content, it must move under RLS first.
