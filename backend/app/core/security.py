import base64
import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class Actor:
    subject: str
    role: Literal["client", "staff", "admin"]
    client_ids: frozenset[str]


def _decode_segment(segment: str) -> bytes:
    return base64.urlsafe_b64decode(segment + "=" * (-len(segment) % 4))


def _encode_segment(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def encode_access_token(actor: Actor, *, expires_at: int) -> str:
    """Create an HS256 token for tests and future portal auth integration."""
    settings = get_settings()
    secret = settings.jwt_secret_key
    if secret is None or not secret.get_secret_value():
        raise RuntimeError("JWT_SECRET_KEY must be configured before signing access tokens.")
    header_json = json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":"))
    header = _encode_segment(header_json.encode())
    payload = _encode_segment(
        json.dumps(
            {
                "sub": actor.subject,
                "role": actor.role,
                "client_ids": sorted(actor.client_ids),
                "iss": settings.jwt_issuer,
                "aud": settings.jwt_audience,
                "exp": expires_at,
            },
            separators=(",", ":"),
        ).encode()
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = hmac.new(secret.get_secret_value().encode(), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_encode_segment(signature)}"


def decode_access_token(token: str) -> Actor:
    settings = get_settings()
    secret = settings.jwt_secret_key
    if secret is None or not secret.get_secret_value():
        raise HTTPException(status_code=503, detail="Authentication is not configured.")
    if len(token) > 8192:
        raise HTTPException(status_code=401, detail="Invalid bearer token.")
    try:
        header_part, payload_part, signature_part = token.split(".")
        header = json.loads(_decode_segment(header_part))
        payload = json.loads(_decode_segment(payload_part))
        signature = _decode_segment(signature_part)
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=401, detail="Invalid bearer token.") from error

    if not isinstance(header, dict) or not isinstance(payload, dict):
        raise HTTPException(status_code=401, detail="Invalid bearer token.")
    if header.get("alg") != "HS256":
        raise HTTPException(status_code=401, detail="Invalid bearer token.")
    signing_input = f"{header_part}.{payload_part}".encode("ascii")
    expected = hmac.new(secret.get_secret_value().encode(), signing_input, hashlib.sha256).digest()
    if not hmac.compare_digest(signature, expected):
        raise HTTPException(status_code=401, detail="Invalid bearer token.")
    if payload.get("iss") != settings.jwt_issuer or payload.get("aud") != settings.jwt_audience:
        raise HTTPException(status_code=401, detail="Invalid bearer token.")
    if type(payload.get("exp")) is not int or payload["exp"] <= int(time.time()):
        raise HTTPException(status_code=401, detail="Expired bearer token.")
    role = payload.get("role")
    subject = payload.get("sub")
    client_ids = payload.get("client_ids", [])
    if not isinstance(role, str) or role not in {"client", "staff", "admin"}:
        raise HTTPException(status_code=401, detail="Invalid bearer token.")
    if not isinstance(subject, str) or not subject:
        raise HTTPException(status_code=401, detail="Invalid bearer token.")
    if not isinstance(client_ids, list) or not all(isinstance(item, str) for item in client_ids):
        raise HTTPException(status_code=401, detail="Invalid bearer token.")
    return Actor(subject=subject, role=role, client_ids=frozenset(client_ids))


def get_current_actor(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> Actor:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer authentication is required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return decode_access_token(credentials.credentials)
