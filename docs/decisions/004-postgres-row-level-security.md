# 004. PostgreSQL with row-level security for tenant isolation

State: proposed (records what the code does, 2026-11-27; awaiting the security owner's review, decision 000)

## Context

One organisation must never see another's data (SEC §5). Filtering in application code alone fails silently when one query forgets the filter.

## Options

1. Shared tables, with forced row-level security keyed on `org_id`.
2. A schema or database per organisation.
3. Application-level filtering only.

## Decision

Shared tables in PostgreSQL 16+, each with forced row-level security:

- Every tenant table inherits `TenantModel` and, in the migration that creates it, calls `tenant_table_operations(...)` from `apps/core/rls.py`. That enables and forces RLS, adds the policy and installs triggers that stop a foreign key pointing at another organisation's row.
- Each request sets `app.org_id` and `app.user_id` for its transaction only (`set_config(..., true)` with `ATOMIC_REQUESTS`). `app_current_org()` raises when no scope is set, so an unscoped query fails instead of returning rows.
- The running app connects as `greenlit_app` (`NOSUPERUSER NOBYPASSRLS`). Only migrations use the owner role. Jobs and scripts use `org_scope(org_id)`.
- A test fails the build if any table with `org_id` lacks forced RLS. The isolation suite covers every endpoint, and records the user cannot see return 404.

## Revisit when

One organisation's volume needs its own database, or a customer contract requires physical separation.
