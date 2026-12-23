# 008. AI provider

State: proposed. Gemini is the leading candidate (2026-11-27). Not accepted until the terms review and the test-set scores below are done. Until then AI stays off for design partners.

## Context

AI drafts requirements, cases, screen ideas, imported defects and release reports (AI §3). The provider must not train on customer data and must keep it only briefly (PRD AI-05, SEC §10), and it must reach the beta targets on the AI test set (M10-02). All calls go through `apps/ai`, so the choice stays reversible.

The code already has `StubProvider` (tests, default) and `GeminiProvider` (development), chosen by `AI_PROVIDER`.

## Options

1. Gemini (Google), already integrated.
2. Claude (Anthropic).
3. GPT (OpenAI).
4. SandBase (OpenAI-compatible gateway), integrated as `SandbaseProvider`. Text and images only, no video. Terms, retention and the free-vs-paid distinction still need review before customer data is sent (AI-05).
5. Two providers behind the same client, for fallback (ARCH).

## Decision (proposed)

Gemini, if all of these hold:

1. **Terms.** Use only the paid API under business terms that exclude training on prompts and outputs. A free or unpaid tier must never receive customer data. Record the retention period for abuse monitoring, and whether shorter or zero retention is available, in the sub-processor list (SEC "Vendors and compliance roadmap").
2. **Region.** Where requests are processed is compatible with the hosting region and cross-border rules chosen in decision 007.
3. **Scores.** On the AI test set (A8, P0-02), run by the M2-10 harness, Gemini meets every beta target: recall ≥ 85%, precision ≥ 80%, case coverage ≥ 70%, keep rate ≥ 75%, citation accuracy ≥ 98%, report accuracy 100%, injection pack 100%. Score at least one other candidate the same way, so the choice is measured rather than assumed.
4. **Cost.** The cost per release at expected beta volume fits the per-organisation AI caps (LAUNCH-TASKS E4).

If any of these fails, try the next candidate under the same tests.

## Blocked by

A8 (test set), M2-10 (eval harness), M2-11 (injection pack), D-007 (region).

## Revisit when

Scores drop after a model update (the M2-10 CI check catches this), the provider's terms change, or cost outgrows revenue.
