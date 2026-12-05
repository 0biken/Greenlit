# 005. Case identity plus immutable case revisions

State: proposed (records what the code does, 2026-11-27; awaiting the lead engineer's review, decision 000)

## Context

A past run must always show exactly what was tested, even after cases are edited (DATA §3, §6). Requirements change too, and cases written against old wording must show as Stale.

## Options

1. Edit cases in place and keep a history table.
2. A stable case identity, with every edit creating a new revision that never changes afterwards.

## Decision

Option 2, in `apps/plans/models.py`. `TestCase` is the stable identity; `CaseRevision` is a content snapshot (title, steps, expected result, priority, review state, origin, type) numbered by `rev_no`. A `PlanVersion` is a list of pointers to revisions (`PlanVersionCase`). Database triggers (migration 0003) refuse any change to a published plan version and its case list; a published version may only move to superseded.

Requirements follow the same pattern (`RequirementRevision`). `CaseRequirement` records which requirement revision a case was written against, and the nightly stale check flags cases whose requirement has moved on.

## Revisit when

Storage from revisions grows too large (prune unreferenced draft revisions first), or users need branching and merging of plans.
