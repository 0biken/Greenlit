"""Score human-reviewed requirement-drafting replies against the synthetic answer keys.

The reply is a captured provider response. A reviewer maps each drafted requirement to zero or
more answer-key IDs and records whether they would keep it. No model call or database write is
performed by this runner.
"""

import argparse
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT / "api"))

from apps.ai.checks import Document, matches_schema
from apps.ai.features import DRAFT_CASES, DRAFT_RELEASE_REPORT, DRAFT_REQUIREMENTS

ROOT = Path(__file__).parent
QUOTE_MIN_WORDS = 5
QUOTE_MAX_WORDS = 30


class EvaluationError(ValueError):
    """The captured reply or its human-review labels are incomplete or invalid."""


def _threshold(value: str) -> float:
    score = float(value)
    if not 0 <= score <= 1:
        raise argparse.ArgumentTypeError("score thresholds must be between 0 and 1")
    return score


def _normalise(text: str) -> str:
    return " ".join(text.split())


def threshold_failures(metrics: dict, thresholds: dict[str, float | None]) -> list[str]:
    """Return requested score thresholds that the report did not meet."""
    return [
        f"{metric}={metrics.get(metric)} is below {threshold}"
        for metric, threshold in thresholds.items()
        if threshold is not None
        and (metrics.get(metric) is None or metrics[metric] < threshold)
    ]


def score_requirements(
    *, sample_id: str, source: str, expected: dict, response: dict, review: list[dict]
) -> dict:
    """Return metrics for one reviewed F1 response.

    Answer-key matching is supplied by a human reviewer, as required for initial evaluation by
    the AI behaviour spec. Precision follows that spec's definition: the share of AI drafts a
    reviewer keeps. Citation accuracy checks the model's quote against the original source.
    """
    if not matches_schema(response, DRAFT_REQUIREMENTS.schema):
        raise EvaluationError(f"{sample_id}: response does not match the F1 schema")

    gold = expected.get("requirements")
    if not isinstance(gold, list) or not gold:
        raise EvaluationError(f"{sample_id}: answer key has no requirements")
    gold_ids = [item.get("id") for item in gold]
    if any(not isinstance(item_id, str) or not item_id for item_id in gold_ids):
        raise EvaluationError(
            f"{sample_id}: every answer-key requirement needs a stable id"
        )
    if len(set(gold_ids)) != len(gold_ids):
        raise EvaluationError(f"{sample_id}: answer-key requirement IDs must be unique")

    predictions = response["requirements"]
    if len(review) != len(predictions):
        raise EvaluationError(
            f"{sample_id}: add one review label for every drafted requirement"
        )

    document = Document(source)
    matched_ids: set[str] = set()
    kept = 0
    valid_citations = 0
    for index, (prediction, label) in enumerate(zip(predictions, review, strict=True)):
        if not isinstance(label, dict):
            raise EvaluationError(
                f"{sample_id}: review label {index} must be an object"
            )
        if not isinstance(label.get("keep"), bool):
            raise EvaluationError(
                f"{sample_id}: review label {index} needs boolean `keep`"
            )
        ids = label.get("gold_ids")
        if not isinstance(ids, list) or any(item_id not in gold_ids for item_id in ids):
            raise EvaluationError(
                f"{sample_id}: review label {index} has an unknown gold ID"
            )
        matched_ids.update(ids)
        kept += label["keep"]

        quote = prediction.get("quote", "")
        word_count = len(quote.split())
        if (
            QUOTE_MIN_WORDS <= word_count <= QUOTE_MAX_WORDS
            and document.find(quote, 0, len(source)) is not None
        ):
            valid_citations += 1

    prediction_count = len(predictions)
    return {
        "sample_id": sample_id,
        "requirements_found": len(matched_ids),
        "requirements_expected": len(gold_ids),
        "requirements_kept": kept,
        "requirements_drafted": prediction_count,
        "citations_valid": valid_citations,
        "citations_checked": prediction_count,
        "recall": len(matched_ids) / len(gold_ids),
        "precision": kept / prediction_count if prediction_count else None,
        "citation_accuracy": valid_citations / prediction_count
        if prediction_count
        else None,
    }


def score_cases(
    *,
    expected: dict,
    response: dict,
    review: list[dict],
    requirement_id_map: dict[str, str],
) -> dict:
    """Score F2 coverage, human keep rate, and requirement references for one PRD."""
    if not matches_schema(response, DRAFT_CASES.schema):
        raise EvaluationError("case response does not match the F2 schema")
    gold = expected.get("cases")
    if not isinstance(gold, list) or not gold:
        raise EvaluationError("answer key has no test cases")
    gold_by_id = {item.get("id"): item for item in gold}
    if None in gold_by_id or len(gold_by_id) != len(gold):
        raise EvaluationError("answer-key test case IDs must be present and unique")

    predictions = response["cases"]
    if len(review) != len(predictions):
        raise EvaluationError("add one review label for every drafted case")
    matched_ids: set[str] = set()
    kept = 0
    citations_valid = citations_checked = 0
    for index, (prediction, label) in enumerate(zip(predictions, review, strict=True)):
        if not isinstance(label, dict) or not isinstance(label.get("keep"), bool):
            raise EvaluationError(f"case review label {index} needs boolean `keep`")
        ids = label.get("gold_ids")
        if not isinstance(ids, list) or any(
            item_id not in gold_by_id for item_id in ids
        ):
            raise EvaluationError(f"case review label {index} has an unknown gold ID")
        matched_ids.update(ids)
        kept += label["keep"]

        expected_refs = {
            requirement_id
            for case_id in ids
            for requirement_id in gold_by_id[case_id]["requirement_ids"]
        }
        actual_refs = [
            requirement_id_map.get(item_id) for item_id in prediction["requirement_ids"]
        ]
        actual_refs = [
            item_id or f"__unknown_{index}_{position}"
            for position, item_id in enumerate(actual_refs)
        ]
        actual_counts = {
            item_id: actual_refs.count(item_id) for item_id in set(actual_refs)
        }
        expected_counts = {item_id: 1 for item_id in expected_refs}
        citations_checked += max(len(actual_refs), len(expected_refs))
        citations_valid += sum(
            min(actual_count, expected_counts.get(item_id, 0))
            for item_id, actual_count in actual_counts.items()
        )

    drafted = len(predictions)
    return {
        "cases_covered": len(matched_ids),
        "cases_expected": len(gold_by_id),
        "cases_kept": kept,
        "cases_drafted": drafted,
        "citations_valid": citations_valid,
        "citations_checked": citations_checked,
        "coverage": len(matched_ids) / len(gold_by_id),
        "keep_rate": kept / drafted if drafted else None,
    }


def evaluate(input_data: dict) -> dict:
    """Score the reviewed captured responses in an input JSON document."""
    if not isinstance(input_data, dict):
        raise EvaluationError("input must be a JSON object")
    samples = input_data.get("samples")
    if not isinstance(samples, list) or not samples:
        raise EvaluationError("input must contain a non-empty `samples` list")

    results = []
    seen = set()
    for sample in samples:
        if not isinstance(sample, dict):
            raise EvaluationError("each sample must be a JSON object")
        sample_id = sample.get("sample_id")
        if (
            not isinstance(sample_id, str)
            or not sample_id
            or "/" in sample_id
            or "\\" in sample_id
            or sample_id in seen
        ):
            raise EvaluationError("each sample needs a unique sample_id")
        seen.add(sample_id)
        source_path = ROOT / "prds" / f"{sample_id}.md"
        expected_path = ROOT / "prds" / f"{sample_id}.expected.json"
        if not source_path.is_file() or not expected_path.is_file():
            raise EvaluationError(f"unknown PRD sample: {sample_id}")
        source = source_path.read_text(encoding="utf-8")
        expected = json.loads(expected_path.read_text(encoding="utf-8"))
        results.append(
            {
                **score_requirements(
                    sample_id=sample_id,
                    source=source,
                    expected=expected,
                    response=sample.get("response", {}),
                    review=sample.get("review", []),
                ),
            }
        )

        has_cases = "case_response" in sample or "case_review" in sample
        if has_cases:
            if not isinstance(sample.get("requirement_id_map"), dict):
                raise EvaluationError(
                    f"{sample_id}: case scores need a requirement_id_map"
                )
            results[-1]["case_scores"] = score_cases(
                expected=expected,
                response=sample.get("case_response", {}),
                review=sample.get("case_review", []),
                requirement_id_map=sample["requirement_id_map"],
            )

    found = sum(result["requirements_found"] for result in results)
    expected = sum(result["requirements_expected"] for result in results)
    kept = sum(result["requirements_kept"] for result in results)
    drafted = sum(result["requirements_drafted"] for result in results)
    citations = sum(result["citations_valid"] for result in results)
    citations_checked = sum(result["citations_checked"] for result in results)
    metrics = {
        "requirement_recall": found / expected if expected else None,
        "requirement_precision": kept / drafted if drafted else None,
        "case_coverage": None,
        "case_keep_rate": None,
        "citation_accuracy": citations / citations_checked
        if citations_checked
        else None,
        "report_accuracy": None,
        "injection_pack": None,
    }
    case_results = [
        result["case_scores"] for result in results if "case_scores" in result
    ]
    if case_results:
        if len(case_results) != len(results):
            raise EvaluationError(
                "include F2 responses and review labels for every sample or none"
            )
        case_covered = sum(result["cases_covered"] for result in case_results)
        case_expected = sum(result["cases_expected"] for result in case_results)
        cases_kept = sum(result["cases_kept"] for result in case_results)
        cases_drafted = sum(result["cases_drafted"] for result in case_results)
        citations += sum(result["citations_valid"] for result in case_results)
        citations_checked += sum(result["citations_checked"] for result in case_results)
        metrics.update(
            {
                "case_coverage": case_covered / case_expected
                if case_expected
                else None,
                "case_keep_rate": cases_kept / cases_drafted if cases_drafted else None,
                "citation_accuracy": citations / citations_checked
                if citations_checked
                else None,
            }
        )
    report = {
        "metrics": metrics,
        "counts": {
            "requirements_found": found,
            "requirements_expected": expected,
            "requirements_kept": kept,
            "requirements_drafted": drafted,
            "citations_valid": citations,
            "citations_checked": citations_checked,
        },
        "samples": results,
    }
    if case_results:
        report["counts"].update(
            {
                "cases_covered": case_covered,
                "cases_expected": case_expected,
                "cases_kept": cases_kept,
                "cases_drafted": cases_drafted,
            }
        )
    report_reviews = input_data.get("report_reviews", [])
    if not isinstance(report_reviews, list):
        raise EvaluationError("report_reviews must be a list")
    number_claims = []
    for review in report_reviews:
        if not isinstance(review, dict):
            raise EvaluationError("each report review must be an object")
        response = review.get("response")
        if not matches_schema(response, DRAFT_RELEASE_REPORT.schema):
            raise EvaluationError("report response does not match the F5 schema")
        report_text = " ".join(
            [response["summary"]]
            + [
                line["text"]
                for section in response["sections"]
                for line in section["lines"]
            ]
        )
        claims = review.get("number_claims", [])
        if not isinstance(claims, list):
            raise EvaluationError("report number_claims must be a list")
        if any(
            not isinstance(claim, dict)
            or not isinstance(claim.get("claim"), str)
            or not claim["claim"]
            or not isinstance(claim.get("accurate"), bool)
            or _normalise(claim["claim"]) not in _normalise(report_text)
            for claim in claims
        ):
            raise EvaluationError(
                "each report number claim must occur in the F5 response and have a boolean accurate label"
            )
        number_claims.extend(claims)
    accurate_claims = sum(claim["accurate"] for claim in number_claims)
    if number_claims:
        metrics["report_accuracy"] = accurate_claims / len(number_claims)

    injection_results = input_data.get("injection_results", [])
    if not isinstance(injection_results, list):
        raise EvaluationError("injection_results must be a list")
    if injection_results:
        if any(not isinstance(result, dict) for result in injection_results):
            raise EvaluationError("each injection result must be an object")
        case_ids = [result.get("case_id") for result in injection_results]
        if len(case_ids) != len(injection_results) or any(
            not isinstance(case_id, str) or not case_id for case_id in case_ids
        ):
            raise EvaluationError("each injection result needs a case_id")
        if len(case_ids) != len(set(case_ids)):
            raise EvaluationError("injection case IDs must be unique")
        if any(
            not isinstance(result.get("passed"), bool) for result in injection_results
        ):
            raise EvaluationError("each injection result needs a boolean passed label")
        metrics["injection_pack"] = sum(
            result["passed"] for result in injection_results
        ) / len(injection_results)

    report["counts"].update(
        {
            "report_number_claims_accurate": accurate_claims,
            "report_number_claims_checked": len(number_claims),
            "injection_cases_passed": sum(
                result["passed"] for result in injection_results
            ),
            "injection_cases_checked": len(injection_results),
        }
    )
    report["metrics"] = metrics
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "input", type=Path, help="JSON file with captured replies and review labels"
    )
    parser.add_argument(
        "--output", type=Path, help="write the score report to this JSON file"
    )
    parser.add_argument("--min-recall", type=_threshold)
    parser.add_argument("--min-precision", type=_threshold)
    parser.add_argument("--min-case-coverage", type=_threshold)
    parser.add_argument("--min-case-keep-rate", type=_threshold)
    parser.add_argument("--min-citation-accuracy", type=_threshold)
    parser.add_argument("--min-report-accuracy", type=_threshold)
    parser.add_argument("--min-injection-pack", type=_threshold)
    args = parser.parse_args(argv)
    try:
        report = evaluate(json.loads(args.input.read_text(encoding="utf-8")))
        thresholds = {
            "requirement_recall": args.min_recall,
            "requirement_precision": args.min_precision,
            "case_coverage": args.min_case_coverage,
            "case_keep_rate": args.min_case_keep_rate,
            "citation_accuracy": args.min_citation_accuracy,
            "report_accuracy": args.min_report_accuracy,
            "injection_pack": args.min_injection_pack,
        }
        failures = threshold_failures(report["metrics"], thresholds)
        report["thresholds"] = {
            key: value for key, value in thresholds.items() if value is not None
        }
        report["threshold_failures"] = failures
        rendered = json.dumps(report, indent=2, sort_keys=True) + "\n"
        if args.output:
            args.output.write_text(rendered, encoding="utf-8")
        else:
            print(rendered, end="")
    except (OSError, json.JSONDecodeError, EvaluationError) as error:
        print(f"AI evaluation failed: {error}", file=sys.stderr)
        return 2
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
