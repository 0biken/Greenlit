# 017. Deleting a project erases everything in it after 30 days (M9-07)

State: accepted (2026-12-27).

## Context

The trash and its restore endpoint existed, but nothing in the product could put a project or a defect there. The nightly purge also could not have erased a deleted project: its records are never soft-deleted themselves, they point at it through protected keys, and published plan versions and signed reports refuse every delete. The trash would have shown a purge date that never came.

## Decision

**Owners and admins can delete a project or a defect.** They are the people who can see the trash, so whoever deletes something can also restore it. Both deletions are in the audit log.

**Deleting a project hides it and everything in it.** Its records are not marked one by one, so restoring it brings back exactly what was there. Its share links answer "not found" while it is deleted. Its key stays taken until it is erased.

**After 30 days the purge erases the project as a whole**, including published plans, signed reports, AI replies and uploaded files. `purge_expired_project` does it in the database, and the triggers that freeze records let a delete through only when the record's project was deleted at least 30 days ago. Nothing else about frozen records changes.

**A defect that another was merged into cannot be deleted.** The merged report lives on only there (decision 014).

## Consequences

- A signed report can now be erased by an owner or admin, 30 days after they delete its project. Its sign-off stays in the audit log.
- As with retests (decision 015), the triggers stop mistakes, not a compromised app: code running as the app role can set a project's `deleted_at` in the past.
- Files attached to a defect deleted on its own stay stored until its project is deleted.
