# Greenlit Phase 1 backlog

Scope agreed with the product owner on 2026-11-29. [TASKS.md](TASKS.md) (M7, M8, M2-10/11 and the new M11) is the checklist; the specs win on any conflict.

## In scope, built in this order

| Step | What | Tasks |
| --- | --- | --- |
| 1 | Project manager role, developer assignee on bugs, release deadline, project stage (Pre-launch or Live) | M11-01 to M11-04 |
| 2 | Report template engine, AI release report from data, report editor, recommendations panel | M11-05, M11-06, M8-04, M8-05 |
| 3 | Screenshots: upload, AI test ideas per screen, user flows, convert to draft cases | M7-01 to M7-03, M11-07 |
| 4 | AI bug filing from screenshots or a screen recording, marked Needs triage; triage sets severity and assignee | M11-08 |
| 5 | Change requests: AI task list for QA and developers, and the impact on the release | M11-09 |
| 6 | AI quality runner and prompt-injection pack, plus a synthetic starter test set | M2-10, M2-11, M11-10 |
| 7 | Unfinished screens: settings (members, projects, project settings, AI usage), defect edit, evidence thumbnails, phone check, UX §9 gaps | M1-19, M5-09, M9-02 |

## Decisions

- AI-filed bugs are created at once and marked Needs triage. They count nowhere and notify no developer until a QA engineer, QA lead or project manager confirms severity and assignee.
- Roles: Owner, Admin, Project manager, QA lead, QA engineer, Developer, Viewer. A project manager plans, reports and triages bugs, assigns, sets deadlines and signs off, but never records results or verifies fixes.
- Reports follow fixed templates (docs/report-templates.md). The first templates are `release_report` and `change_request`; more come later.

## Owned by other developers

- Email delivery through Brevo (decision 009), bounce handling, the in-app notification list. Phase 1 code only writes notification records through `notify_once`, so delivery plugs in.
- Hosting, Redis, the Celery worker and beat schedule (D-007).

## Later

- Demo organisation with realistic data, after the steps above.
- Billing. The demo is free. Profit check: at $15 per organisation, a 70% margin needs about 50+ paying organisations and the AI allowance capped near $1.50 to $2 of Gemini cost per month. At $15 per seat, 70% is met at any size.
- Phase 2: Figma import, Jira sync. Phase 3: GitHub.
