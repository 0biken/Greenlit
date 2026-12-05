# Synthetic AI evaluation starter set

This is a small, fictional data set for exercising Greenlit's AI draft features before the
Phase 0, expert-authored data set is available. It contains no customer data. It is suitable
for development and smoke evaluation only; it is not evidence that a provider meets the beta
quality targets.

## Contents

- `prds/`: three product requirement documents with human-written F1 answer keys.
- `screenshots/`: two ordered screen sets with human-written F3 observations and flow keys.
- `recordings/`: one short, synthetic checkout error recording with an F6 answer key.

The answer keys describe the expected content and source evidence. They are intentionally
separate from the source material so an evaluator can compare drafts without leaking answers
into a model prompt. Exact scoring and CI gating belong to M2-10; this directory does not
claim to implement that runner. The hostile-document pack belongs to M2-11.

All names, products, amounts, and UI content are fictional. The fixtures contain no real
personal, payment, or customer data.
