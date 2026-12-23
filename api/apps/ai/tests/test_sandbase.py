"""SandbaseProvider against a faked HTTP layer: no network, no real key."""

import pytest
import requests

from apps.ai.providers import Media, ProviderUnavailable, Request, SandbaseProvider


class FakeResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        if self._payload is None:
            raise ValueError("no json")
        return self._payload


def _request(images=()):
    return Request("draft_requirements", "rules", "doc text", "", {"type": "object"}, images=images)


def _ok_payload(text='{"requirements": []}'):
    return {
        "choices": [{"message": {"role": "assistant", "content": text}}],
        "usage": {"prompt_tokens": 120, "completion_tokens": 15, "total_tokens": 135},
    }


@pytest.fixture
def provider(settings):
    settings.SANDBASE_API_KEY = "test-key"
    settings.SANDBASE_MODEL = "deepseek/deepseek-test"
    settings.SANDBASE_BASE_URL = "https://api.sandbase.ai/v1"
    return SandbaseProvider()


def test_reply_text_and_tokens(provider, monkeypatch):
    sent = {}

    def post(url, headers, json, timeout):
        sent.update(url=url, headers=headers, body=json)
        return FakeResponse(payload=_ok_payload())

    monkeypatch.setattr(requests, "post", post)
    reply = provider.complete(_request())
    assert reply.text == '{"requirements": []}'
    assert (reply.model, reply.tokens_in, reply.tokens_out) == ("deepseek/deepseek-test", 120, 15)
    assert sent["url"] == "https://api.sandbase.ai/v1/chat/completions"
    assert sent["headers"] == {"Authorization": "Bearer test-key"}
    assert "tools" not in sent["body"]
    assert sent["body"]["model"] == "deepseek/deepseek-test"
    assert sent["body"]["response_format"] == {"type": "json_object"}
    # The whole message is one user turn whose first part is the prompt text.
    content = sent["body"]["messages"][0]["content"]
    assert sent["body"]["messages"][0]["role"] == "user"
    assert content[0]["type"] == "text" and "doc text" in content[0]["text"]


def test_images_are_sent_inline_after_their_label(provider, monkeypatch):
    sent = {}

    def post(url, headers, json, timeout):
        sent.update(body=json)
        return FakeResponse(payload=_ok_payload())

    monkeypatch.setattr(requests, "post", post)
    provider.complete(_request(images=(Media(label="S1", mime="image/png", data=b"\x89PNG"),)))
    content = sent["body"]["messages"][0]["content"]
    label = next(p for p in content if p["type"] == "text" and p["text"] == "Image S1:")
    image = next(p for p in content if p.get("type") == "image_url")
    assert content.index(label) < content.index(image)
    assert image["image_url"]["url"].startswith("data:image/png;base64,")


def test_video_is_refused_without_a_request(provider, monkeypatch):
    def post(*a, **k):
        raise AssertionError("must not call the API for a video request")

    monkeypatch.setattr(requests, "post", post)
    with pytest.raises(ProviderUnavailable):
        provider.complete(_request(images=(Media(label="V1", mime="video/webm", data=b"\x00"),)))


@pytest.mark.parametrize("status", [400, 401, 402, 429, 503])
def test_http_errors_are_unavailable_without_the_body(provider, monkeypatch, status):
    monkeypatch.setattr(
        requests, "post", lambda *a, **k: FakeResponse(status, {"error": "secret doc text"})
    )
    with pytest.raises(ProviderUnavailable) as caught:
        provider.complete(_request())
    assert str(status) in str(caught.value)
    assert "secret doc text" not in str(caught.value)


def test_network_error_is_unavailable(provider, monkeypatch):
    def post(*a, **k):
        raise requests.ConnectionError("down")

    monkeypatch.setattr(requests, "post", post)
    with pytest.raises(ProviderUnavailable):
        provider.complete(_request())


def test_unreadable_reply_is_unavailable(provider, monkeypatch):
    monkeypatch.setattr(requests, "post", lambda *a, **k: FakeResponse(payload={"choices": []}))
    with pytest.raises(ProviderUnavailable):
        provider.complete(_request())


def test_null_content_is_unavailable(provider, monkeypatch):
    payload = {"choices": [{"message": {"content": None}}], "usage": {}}
    monkeypatch.setattr(requests, "post", lambda *a, **k: FakeResponse(payload=payload))
    with pytest.raises(ProviderUnavailable):
        provider.complete(_request())


def test_missing_key_is_unavailable(settings):
    settings.SANDBASE_API_KEY = ""
    with pytest.raises(ProviderUnavailable):
        SandbaseProvider().complete(_request())
