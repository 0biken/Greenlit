# 015. The purge erases a deleted defect's retests (M9-07)

State: accepted (2026-12-13).

## Context

Deleted items are recoverable for 30 days (PRD §9), then the nightly `purge` job hard-deletes them (ARCH §6). Retests are test history that is never overwritten, and the app role could only read and insert them (M5-01). A retest points at its defect, so a deleted defect with retests could not be erased without erasing them.

## Decision

**A deleted defect is erased 30 days later together with its retests.** Keeping it would have meant that some deleted records are never removed.

**Retests are otherwise still append-only.** The app role gains `DELETE` on `defects_retest`, and a trigger refuses any delete unless the retest's defect has been soft-deleted for 30 days. It applies to every role. `UPDATE` stays revoked.

**A defect something else still needs is kept, with its retests.** For example, one that an imported draft was merged into.

## Consequences

- The trigger stops mistakes, not a compromised app: code running as the app role can set a defect's `deleted_at` in the past and then delete its retests.
- QA metrics counted from retests no longer include erased ones.
- The audit log keeps its entries for the erased defect.
- Evidence files stay stored; purging files is not built yet.
