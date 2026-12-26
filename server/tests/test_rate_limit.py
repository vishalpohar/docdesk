from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from src.rate_limit import RateLimiter


def _req(ip: str):
    return SimpleNamespace(client=SimpleNamespace(host=ip))


def test_rate_limiter_blocks_over_limit():
    limiter = RateLimiter(max_requests=2, window_seconds=60)
    limiter.check(_req("127.0.0.1"))
    limiter.check(_req("127.0.0.1"))

    with pytest.raises(HTTPException) as exc:
        limiter.check(_req("127.0.0.1"))
    assert exc.value.status_code == 429


def test_rate_limiter_isolates_ips():
    limiter = RateLimiter(max_requests=1, window_seconds=60)
    limiter.check(_req("10.0.0.1"))
    # Different IP should still be allowed
    limiter.check(_req("10.0.0.2"))
