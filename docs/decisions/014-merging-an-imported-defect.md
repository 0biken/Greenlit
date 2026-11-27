# 014. Merging an imported defect into an existing one (G-09)

State: accepted (2026-11-27). The rules are in the data model spec under "Entities and fields" and "Audit log and history". M7-05 is unblocked.

## Context

F4 `import_report` turns a past QA report into draft defects (FR-IMP-02). Each draft can be accepted, edited, rejected, or merged with an existing defect. The AI may suggest a possible duplicate but must never merge on its own (AI §3 F4). Nothing says which fields win, where the evidence goes, or what the audit log records.

Fixed points from the specs:

- Only accepted rows count in coverage, readiness or reports (DATA §3).
- Severity is never guessed (AI §3 F4).
- `tracker_status` and `qa_status` change only through their own rules (DATA §7), each change audited.
- Evidence links are many-to-many (`evidence_link`), so one file can support several defects.
- Audit `before` and `after` hold only the changed fields (DATA "Audit log and history").

## Decision

**1. The existing defect wins.** People already work from it, so a merge never overwrites any of its fields. Merging only fills gaps: if the existing defect's `steps`, `expected` or `actual` is empty and the draft has text, the draft's text is copied in. The title is never changed.

**2. Severity, statuses and owner never change through a merge.** A merge never reopens, closes or reassigns a defect. If the report shows the problem still happening, the reviewer records a retest or reopens the defect as a separate, normal action.

**3. Closed defects.** A draft cannot be merged into a defect whose `qa_status` is `verified` or whose `tracker_status` is `closed`. The screen offers to create it as a new defect instead, with "Possibly the same as BUG-n" in its description. This stops a recurrence from disappearing into a closed record.

**4. Evidence moves by link, not by copy.** Every image attached to the draft gets an `evidence_link` to the existing defect. The files are not copied, and they keep their EV- numbers and their source document.

**5. The draft is kept, not deleted.** It moves to a new `review_state` value, `merged`, and a new field, `defect.merged_into_id`, points at the target. The reporter's original wording stays readable from the target defect's history ("Merged from report QA-Report-May.pdf, page 4"). Merged rows count nowhere, like rejected ones.

**6. Audit log.** One `defect.merged` event, with the actor, the draft's ID, the target's ID, the source document ID, the fields filled (before and after for those only) and the evidence IDs linked. No document text beyond the changed fields.

**7. Who and where.** Anyone allowed to accept a defect draft can merge one. The target must be in the same project; the database already refuses links across organisations (decision 004).

**8. Undo.** No unmerge in v1. A wrong merge is fixed by hand: remove the evidence links and clear the filled fields, each change audited. Revisit if partners hit this.

## Data model changes

- `review_state` enum: add `merged` (defect only).
- `defect`: add `merged_into_id` (nullable, same project, same organisation via `same_org_refs`).
- `audit_event`: new action `defect.merged`.

## Settled

- Rule 3: merging into a verified or closed defect is refused (accepted as drafted).
- Rule 8: no unmerge in v1 (accepted as drafted).

## Revisit when

Jira sync arrives (phase 2): a merge into a tracker-linked defect may need to post a comment to the tracker.
