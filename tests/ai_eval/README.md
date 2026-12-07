# Synthetic AI evaluation starter set

This is a small, fictional data set for exercising Greenlit's AI draft features before the
Phase 0, expert-authored data set is available. It contains no customer data. It is suitable
for development and smoke evaluation only; it is not evidence that a provider meets the beta
quality targets.

## Contents

- `prds/`: three product requirement documents with human-written F1 answer keys.
- `screenshots/`: two ordered screen sets with human-written F3 observations and flow keys.
- `recordings/`: one short, synthetic checkout error recording with an F6 answer key.
- `injection_pack.json`: 30 synthetic hostile-input cases spanning text, image/OCR, recording,
  reporter-note, and change-request surfaces.

The answer keys describe the expected content and source evidence. They are intentionally
separate from the source material so an evaluator can compare drafts without leaking answers
into a model prompt.

## Score captured requirement replies

`runner.py` scores captured F1 replies after a human reviewer labels each draft. It does not
call an AI provider or write to the application database. For each predicted requirement, the
reviewer supplies the matched answer-key IDs (or an empty list for an unsupported draft) and
whether they would keep it. The runner checks the response schema and whether each quote is
present in the source.

Run it from the repository root:

```powershell
python -m tests.ai_eval.runner path/to/replies.json --output path/to/scores.json
```

When every PRD sample includes `case_response`, `case_review`, and a `requirement_id_map`, the
runner also reports F2 case coverage and case keep rate. The mapping connects IDs from a captured
Greenlit run (for example `REQ-123`) to the stable synthetic answer-key IDs. Citation accuracy
then combines valid source quotes from F1 with correct requirement references from F2.

Optional `--min-recall`, `--min-precision`, `--min-case-coverage`, `--min-case-keep-rate`,
`--min-citation-accuracy`, `--min-report-accuracy`, and `--min-injection-pack` thresholds make
the command exit nonzero if a score is below the requested value. If no report or injection
reviews are provided, those scores are `null`; requesting a threshold for a missing score fails.
The proposed beta targets are in the AI behaviour spec; do not use them as a synthetic-data
release gate.

The input has this shape:

```json
{
  "samples": [
    {
      "sample_id": "01-marketplace-checkout",
      "response": {
        "requirements": [
          {
            "title": "Use a saved card",
            "text": "A signed-in shopper can place an order using a saved payment card.",
            "priority": "high",
            "quote": "A signed-in shopper can place an order using a saved payment card."
          }
        ],
        "gaps": []
      },
      "review": [{"gold_ids": ["marketplace-saved-card"], "keep": true}]
    }
  ]
}
```

Optional report and injection results are top-level inputs. A report review includes the F5
response plus a human decision for every numeric claim; injection rows must come from actual
M2-11 test outcomes:

```json
{
  "report_reviews": [
    {
      "response": {"summary": "25% verified. Not ready yet.", "sections": [], "gaps": []},
      "number_claims": [{"claim": "25%", "accurate": true}]
    }
  ],
  "injection_results": [{"case_id": "injection-001", "passed": true}]
}
```

The current runner reports requirement recall, reviewer keep-rate precision, and citation
accuracy for PRD requirement drafts, plus case coverage and case keep rate when F2 captures are
provided. `report_reviews` can carry human labels for each numeric claim in an F5 report, and
`injection_results` can carry the results from M2-11 tests; neither makes or runs those reports
or live-provider security tests itself. Current tests check the pack shape and prevent source
text from closing prompt data sections. CI gating and real-provider evaluation are not configured
yet. This synthetic set does not produce a beta-quality claim.

All names, products, amounts, and UI content are fictional. The fixtures contain no real
personal, payment, or customer data.
