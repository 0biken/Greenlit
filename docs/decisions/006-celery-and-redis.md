# 006. Celery and Redis for background jobs

State: proposed (records what the code does, 2026-11-27; awaiting the lead engineer's review, decision 000)

## Context

Document parsing, AI drafting, file scanning, reminders, the daily digest and the stale check must run outside the request, with retries and schedules (ARCH §6).

## Options

1. Celery with Redis as the broker.
2. Dramatiq.
3. The hosting platform's own queue.

## Decision

Celery with Redis as the broker. All slow work goes through `apps/core/jobs.py`, which keeps a `Job` row per task in the organisation's scope:

- job arguments are IDs only, and each job runs inside `org_scope(org_id)`;
- jobs are safe to run twice, acknowledge late, and retry with growing delays (up to 10 minutes), then end `dead`, where an admin can re-run them;
- errors record a class or a message for people (`JobFailure`), never document text;
- Celery beat runs the schedules (reminders every 15 minutes, the digest hourly, the stale check nightly), each queueing one job per organisation.

Locally, tasks run eagerly (`CELERY_TASK_ALWAYS_EAGER`). The same Redis also holds rate-limit counters on a separate database index (decision 011).

## Revisit when

The hosting platform chosen in decision 007 offers a managed queue that is cheaper to run, or job volume needs priorities Celery handles poorly.
