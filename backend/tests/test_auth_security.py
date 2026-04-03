import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.core.rate_limit import enforce_rate_limit
from app.core.security import enforce_password_policy


def _mock_request() -> Request:
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/",
            "headers": [],
            "client": ("127.0.0.1", 9000),
            "scheme": "http",
            "server": ("testserver", 80),
            "query_string": b"",
        }
    )


def test_enforce_password_policy_accepts_strong_password() -> None:
    enforce_password_policy("StrongPass1!")


def test_enforce_password_policy_rejects_weak_password() -> None:
    with pytest.raises(HTTPException):
        enforce_password_policy("weak")


def test_enforce_rate_limit_blocks_after_limit() -> None:
    request = _mock_request()
    enforce_rate_limit(request, bucket="test:auth", max_requests=2, window_seconds=60)
    enforce_rate_limit(request, bucket="test:auth", max_requests=2, window_seconds=60)
    with pytest.raises(HTTPException) as exc:
        enforce_rate_limit(request, bucket="test:auth", max_requests=2, window_seconds=60)
    assert exc.value.status_code == 429
