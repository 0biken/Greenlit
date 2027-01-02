"""Tests for Railway runtime readiness: ALLOWED_HOSTS and CACHE_URL Redis fallback."""

import importlib


def test_production_settings_railway_hosts_and_cache_fallback(monkeypatch):
    monkeypatch.setenv("DJANGO_SECRET_KEY", "test-secret")
    monkeypatch.setenv("DATABASE_URL", "sqlite:///test_railway.db")
    monkeypatch.setenv("DJANGO_ALLOWED_HOSTS", "app.example.com")
    monkeypatch.setenv("RAILWAY_ENVIRONMENT", "production")
    monkeypatch.setenv("RAILWAY_PUBLIC_DOMAIN", "greenlit-api-production.up.railway.app")
    monkeypatch.setenv("REDIS_URL", "redis://redis.railway.internal:6379/0")
    monkeypatch.delenv("CACHE_URL", raising=False)

    import config.settings.base as base_mod
    import config.settings.production as prod_mod

    try:
        importlib.reload(base_mod)
        importlib.reload(prod_mod)
        assert "healthcheck.railway.app" in prod_mod.ALLOWED_HOSTS
        assert "greenlit-api-production.up.railway.app" in prod_mod.ALLOWED_HOSTS
        assert prod_mod.CACHES["default"]["LOCATION"] == "redis://redis.railway.internal:6379/0"
    finally:
        monkeypatch.delenv("RAILWAY_ENVIRONMENT", raising=False)
        monkeypatch.delenv("RAILWAY_PUBLIC_DOMAIN", raising=False)
        importlib.reload(base_mod)
        importlib.reload(prod_mod)


def test_production_is_invite_only_unless_told_otherwise(monkeypatch):
    monkeypatch.setenv("DJANGO_SECRET_KEY", "test-secret")
    monkeypatch.setenv("DATABASE_URL", "sqlite:///test_railway.db")
    monkeypatch.delenv("BETA_INVITE_ONLY", raising=False)

    import config.settings.base as base_mod
    import config.settings.production as prod_mod

    try:
        importlib.reload(base_mod)
        assert base_mod.BETA_INVITE_ONLY is False
        assert importlib.reload(prod_mod).BETA_INVITE_ONLY is True
        monkeypatch.setenv("BETA_INVITE_ONLY", "false")
        assert importlib.reload(prod_mod).BETA_INVITE_ONLY is False
    finally:
        monkeypatch.delenv("BETA_INVITE_ONLY", raising=False)
        importlib.reload(base_mod)
        importlib.reload(prod_mod)
