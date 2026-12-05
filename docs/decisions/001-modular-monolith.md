# 001. A modular monolith, not microservices

State: proposed (records what the code does, 2026-11-27; awaiting the lead engineer's review, decision 000)

## Context

Phase 1 is built by one engineer plus the founder. Tenant isolation must hold everywhere (SEC §5), and AI, files and jobs each need one controlled entry point.

## Options

1. One deployable Django project split into apps with clear boundaries.
2. Separate services (API, AI, files, jobs) talking over the network.

## Decision

One Django project (`api/`) with one app per domain under `api/apps/`: `core` (organisations, tenancy, jobs, flags), `sources`, `requirements`, `plans`, `runs`, `defects`, `inbox`, `reports`, `ai`, `files`. The web process and the Celery worker run the same code.

Boundaries are kept by rule, not by network: AI calls go only through `apps/ai`, files only through `apps/files`, slow work only through `apps/core/jobs.py`. One database and one transaction per request keep row-level security simple (decision 004).

## Revisit when

A part needs to scale or deploy on its own schedule (most likely AI or document parsing), or the team grows past what one codebase serves well.
