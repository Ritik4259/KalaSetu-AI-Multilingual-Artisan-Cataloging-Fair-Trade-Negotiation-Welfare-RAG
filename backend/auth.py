import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from pathlib import Path
from typing import Callable, Literal

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

import database

BACKEND_DIR = Path(__file__).resolve().parent
SECRET_FILE = BACKEND_DIR / ".auth_secret"

bearer_scheme = HTTPBearer(auto_error=False)


def _get_auth_secret() -> bytes:
    env_secret = os.getenv("KALASETU_AUTH_SECRET")
    if env_secret:
        return env_secret.encode("utf-8")
    if SECRET_FILE.exists():
        return SECRET_FILE.read_text(encoding="utf-8").strip().encode("utf-8")
    generated = secrets.token_hex(32)
    SECRET_FILE.write_text(generated, encoding="utf-8")
    return generated.encode("utf-8")


def hash_password(password: str) -> str:
    """Hash a plaintext password using salted scrypt."""
    salt = os.urandom(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return f"{salt.hex()}:{digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored salt:digest scrypt hash."""
    try:
        salt_hex, digest_hex = stored_hash.split(":", 1)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
    except ValueError:
        return False
    candidate = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return hmac.compare_digest(candidate, expected)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(raw: str) -> bytes:
    padding = "=" * (-len(raw) % 4)
    return base64.urlsafe_b64decode(raw + padding)


def create_access_token(user: dict, ttl_seconds: int = 7 * 24 * 3600) -> str:
    """Create an HMAC-SHA256 signed bearer token bound to user_id and role."""
    payload = {
        "sub": user["user_id"],
        "username": user["username"],
        "role": user["role"],
        "exp": int(time.time()) + ttl_seconds,
    }
    encoded_payload = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signature = hmac.new(_get_auth_secret(), encoded_payload.encode("ascii"), hashlib.sha256).digest()
    return f"{encoded_payload}.{_b64url_encode(signature)}"


def decode_access_token(token: str) -> dict:
    """Validate token signature and expiry and return decoded claims."""
    try:
        encoded_payload, encoded_sig = token.split(".", 1)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid authentication token.") from exc

    expected_sig = hmac.new(_get_auth_secret(), encoded_payload.encode("ascii"), hashlib.sha256).digest()
    try:
        actual_sig = _b64url_decode(encoded_sig)
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Malformed authentication token.") from exc

    if not hmac.compare_digest(actual_sig, expected_sig):
        raise HTTPException(status_code=401, detail="Authentication token signature is invalid.")

    try:
        claims = json.loads(_b64url_decode(encoded_payload).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Corrupted authentication token.") from exc

    if int(claims.get("exp", 0)) <= int(time.time()):
        raise HTTPException(status_code=401, detail="Session expired. Please log in again.")

    return claims


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict:
    """FastAPI dependency returning the authenticated user record from SQLite."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Authentication required. Please log in.")

    claims = decode_access_token(credentials.credentials)
    user = database.get_user_by_id(claims.get("sub", ""))
    if not user:
        raise HTTPException(status_code=401, detail="Account no longer exists. Please log in again.")
    return {
        "user_id": user["user_id"],
        "username": user["username"],
        "role": user["role"],
        "created_at": user["created_at"],
    }


def require_role(role: Literal["seller", "buyer"]) -> Callable:
    """FastAPI dependency enforcing that the logged-in user holds the specified role."""

    def _checker(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] != role:
            raise HTTPException(
                status_code=403,
                detail=f"Access denied. This feature is restricted to {role} accounts.",
            )
        return user

    return _checker
