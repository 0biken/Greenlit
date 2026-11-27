# 010. Polling, not server-sent events, for job progress

State: proposed (records what the code does, 2026-11-27; awaiting the lead engineer's review, decision 000)

## Context

Users wait for parsing, AI drafting and file scans to finish (M1-17, M8-01). The browser needs progress without refreshing the page.

## Options

1. Poll the job's status every few seconds while it runs.
2. Server-sent events pushed from the server.

## Decision

Polling. Jobs record progress (`job.set_progress(step, total, label)`), and the front end's TanStack Query hooks (`web/src/api/queries.ts`) refetch every 2 seconds only while a job is running, then stop. This works through any proxy, needs no long-lived connections on the web workers, and keeps every read on the normal request path, so row-level security and the permission table apply unchanged.

## Revisit when

Many users watch jobs at once and polling load shows on the database, or the product needs live updates beyond job progress (for example several people working in the same run).
