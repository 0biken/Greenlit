"""Lightweight cache-backed 24-hour security & operational counters (AP-23, M9-05).

Stores only integer counts per UTC hour bucket (zero PII, zero customer content).
"""

from datetime import datetime, timedelta
from typing import Literal

from django.core.cache import cache
from django.utils import timezone

SecurityEventKind = Literal["cross_org_404", "login_lockout", "rls_error"]

_TTL_SECONDS = 25 * 60 * 60


def _bucket_key(kind: str, at: datetime) -> str:
    return f"ops:sec:{kind}:{at:%Y%m%d%H}"


def record_security_event(kind: SecurityEventKind, now: datetime | None = None) -> None:
    """Increment the current UTC hour counter for `kind`. Never raises on cache failure."""
    at = now or timezone.now()
    key = _bucket_key(kind, at)
    try:
        cache.add(key, 0, _TTL_SECONDS)
        try:
            cache.incr(key)
        except ValueError:
            cache.set(key, 1, _TTL_SECONDS)
    except Exception:  # noqa: BLE001 (monitoring counter must never break request handling)
        return


def count_security_events_24h(kind: SecurityEventKind, now: datetime | None = None) -> int:
    """Sum the last 24 UTC hour buckets for `kind`."""
    at = now or timezone.now()
    keys = [_bucket_key(kind, at - timedelta(hours=offset)) for offset in range(24)]
    try:
        values = cache.get_many(keys)
    except Exception:  # noqa: BLE001
        return 0
    return sum(int(v) for v in values.values() if isinstance(v, int))
