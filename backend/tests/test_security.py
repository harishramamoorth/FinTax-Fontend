import time

import pytest
from fastapi import HTTPException
from pydantic import SecretStr

from app.core import security
from app.core.config import Settings
from app.core.security import Actor, decode_access_token, encode_access_token


def test_signed_token_round_trips_actor(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        security,
        "get_settings",
        lambda: Settings(
            jwt_secret_key=SecretStr("test-secret"),
            jwt_issuer="test-issuer",
            jwt_audience="test-audience",
        ),
    )
    expected = Actor("staff-1", "staff", frozenset({"client-1"}))
    token = encode_access_token(expected, expires_at=int(time.time()) + 60)

    assert decode_access_token(token) == expected


def test_expired_token_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        security,
        "get_settings",
        lambda: Settings(jwt_secret_key=SecretStr("test-secret")),
    )
    token = encode_access_token(
        Actor("client-1", "client", frozenset({"client-1"})),
        expires_at=int(time.time()) - 1,
    )

    with pytest.raises(HTTPException) as error:
        decode_access_token(token)

    assert error.value.status_code == 401
