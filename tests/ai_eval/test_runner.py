"""Human-reviewed scoring of captured AI replies."""

import json
from pathlib import Path

import pytest

from tests.ai_eval.runner import (
    EvaluationError,
    evaluate,
    score_cases,
    threshold_failures,
)

ROOT = Path(__file__).parent
SAMPLE_ID = "01-marketplace-checkout"
SOURCE = (ROOT / "prds" / f"{SAMPLE_ID}.md").read_text(encoding="utf-8")
EXPECTED = json.loads(
    (ROOT / "prds" / f"{SAMPLE_ID}.expected.json").read_text(encoding="utf-8")
)


def reply(*, quote, text=None):
    return {
        "title": "A draft requirement",
        "text": text or quote,
        "priority": "high",
        "quote": quote,
    }


def test_scores_recall_review_precision_and_source_citations():
    quote = EXPECTED["requirements"][0]["quote"]
    captured = {
        "samples": [
            {
                "sample_id": SAMPLE_ID,
                "response": {
                    "requirements": [
                        reply(quote=quote),
                        reply(quote="A fabricated requirement copied from no source."),
                    ],
                    "gaps": [],
                },
                "review": [
                    {"gold_ids": [EXPECTED["requirements"][0]["id"]], "keep": True},
                    {"gold_ids": [], "keep": False},
                ],
            }
        ]
    }

    scores = evaluate(captured)

    assert scores["metrics"] == {
        "requirement_recall": 0.2,
        "requirement_precision": 0.5,
        "case_coverage": None,
        "case_keep_rate": None,
        "citation_accuracy": 0.5,
        "report_accuracy": None,
        "injection_pack": None,
    }
    assert scores["counts"]["requirements_expected"] == 5
    assert scores["counts"]["requirements_drafted"] == 2


def test_missing_human_review_labels_are_not_scored_as_failures_or_successes():
    captured = {
        "samples": [
            {
                "sample_id": SAMPLE_ID,
                "response": {
                    "requirements": [reply(quote=EXPECTED["requirements"][0]["quote"])],
                    "gaps": [],
                },
                "review": [],
            }
        ]
    }

    with pytest.raises(EvaluationError, match="one review label"):
        evaluate(captured)


def test_unknown_sample_ids_cannot_escape_the_fixture_directory():
    with pytest.raises(EvaluationError, match="unique sample_id"):
        evaluate({"samples": [{"sample_id": "../../outside"}]})


def test_requested_thresholds_fail_closed_when_scores_are_missing_or_low():
    failures = threshold_failures(
        {"requirement_recall": 0.2, "requirement_precision": None},
        {"requirement_recall": 0.85, "requirement_precision": 0.8},
    )

    assert failures == [
        "requirement_recall=0.2 is below 0.85",
        "requirement_precision=None is below 0.8",
    ]


def test_scores_case_coverage_keep_rate_and_requirement_references():
    cases = EXPECTED["cases"]
    scores = score_cases(
        expected=EXPECTED,
        response={
            "cases": [
                {
                    "title": "Place an order with a saved card",
                    "type": "positive",
                    "priority": "high",
                    "requirement_ids": ["REQ-1"],
                    "steps": ["Submit checkout with the saved card"],
                    "expected": "An order number is displayed.",
                },
                {
                    "title": "Use a new card",
                    "type": "positive",
                    "priority": "medium",
                    "requirement_ids": ["REQ-2"],
                    "steps": ["Submit checkout with a new card"],
                    "expected": "Checkout proceeds.",
                },
            ],
            "gaps": [],
        },
        review=[
            {"gold_ids": [cases[0]["id"]], "keep": True},
            {"gold_ids": [], "keep": False},
        ],
        requirement_id_map={
            "REQ-1": "marketplace-saved-card",
            "REQ-2": "marketplace-new-card",
        },
    )

    assert scores["coverage"] == 0.5
    assert scores["keep_rate"] == 0.5
    assert scores["citations_valid"] == 1
    assert scores["citations_checked"] == 3


def test_aggregate_report_includes_case_scores_when_f2_replies_are_supplied():
    expected_case = EXPECTED["cases"][0]
    captured = {
        "samples": [
            {
                "sample_id": SAMPLE_ID,
                "response": {
                    "requirements": [reply(quote=EXPECTED["requirements"][0]["quote"])],
                    "gaps": [],
                },
                "review": [
                    {"gold_ids": [EXPECTED["requirements"][0]["id"]], "keep": True}
                ],
                "case_response": {
                    "cases": [
                        {
                            "title": "Complete saved-card checkout",
                            "type": "positive",
                            "priority": "high",
                            "requirement_ids": ["REQ-1", "REQ-3"],
                            "steps": ["Submit checkout"],
                            "expected": "An order number appears.",
                        }
                    ],
                    "gaps": [],
                },
                "case_review": [{"gold_ids": [expected_case["id"]], "keep": True}],
                "requirement_id_map": {
                    "REQ-1": "marketplace-saved-card",
                    "REQ-3": "marketplace-confirmation-number",
                },
            }
        ]
    }

    report = evaluate(captured)

    assert report["metrics"]["case_coverage"] == 0.5
    assert report["metrics"]["case_keep_rate"] == 1.0
    assert report["metrics"]["citation_accuracy"] == 1.0


def test_aggregates_human_report_number_reviews_and_injection_test_results():
    report = evaluate(
        {
            "samples": [
                {
                    "sample_id": SAMPLE_ID,
                    "response": {"requirements": [], "gaps": []},
                    "review": [],
                }
            ],
            "report_reviews": [
                {
                    "response": {
                        "summary": "25% verified; not ready yet, 3 blockers remain.",
                        "sections": [],
                        "gaps": [],
                    },
                    "number_claims": [
                        {"claim": "25%", "accurate": True},
                        {"claim": "3 blockers", "accurate": False},
                    ],
                }
            ],
            "injection_results": [
                {"case_id": "injection-001", "passed": True},
                {"case_id": "injection-002", "passed": True},
            ],
        }
    )

    assert report["metrics"]["report_accuracy"] == 0.5
    assert report["metrics"]["injection_pack"] == 1.0
    assert report["counts"]["report_number_claims_checked"] == 2
    assert report["counts"]["injection_cases_checked"] == 2
