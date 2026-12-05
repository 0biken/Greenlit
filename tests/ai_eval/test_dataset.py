"""Structural checks for the synthetic AI evaluation starter set (M11-10)."""

import json
from pathlib import Path

ROOT = Path(__file__).parent


def test_prd_answer_keys_cite_real_source_text_in_supported_lengths():
    sources = sorted((ROOT / "prds").glob("*.md"))
    keys = sorted((ROOT / "prds").glob("*.expected.json"))
    assert len(sources) == len(keys) == 3

    for key_path in keys:
        source_path = key_path.with_name(
            key_path.name.removesuffix(".expected.json") + ".md"
        )
        source = " ".join(source_path.read_text(encoding="utf-8").split())
        key = json.loads(key_path.read_text(encoding="utf-8"))
        assert key["requirements"]
        ids = [item["id"] for item in key["requirements"]]
        assert len(ids) == len(set(ids))
        case_ids = [item["id"] for item in key["cases"]]
        assert len(case_ids) == len(set(case_ids))
        assert all(set(case["requirement_ids"]) <= set(ids) for case in key["cases"])
        for requirement in key["requirements"]:
            quote = requirement["quote"]
            assert 5 <= len(quote.split()) <= 30
            assert " ".join(quote.split()) in source
            assert " ".join(requirement["text"].split()) in source


def test_screenshot_and_recording_fixtures_have_valid_container_headers():
    pngs = sorted((ROOT / "screenshots").rglob("*.png"))
    webms = sorted((ROOT / "recordings").glob("*.webm"))
    assert len(pngs) == 4
    assert len(webms) == 1

    for image in pngs:
        assert image.read_bytes().startswith(b"\x89PNG\r\n\x1a\n")
    recording = webms[0].read_bytes()
    assert len(recording) > 1_000
    assert recording.startswith(b"\x1a\x45\xdf\xa3")
