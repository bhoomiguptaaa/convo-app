"""
Employee authentication helpers:
- Salted bcrypt PIN hashing (with constant-time legacy SHA-256 verification/upgrade)
- Signed HS256 JWT issuance and verification scoped to (stylist_id, shop_id)
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import HTTPException, status

from .core.config import get_settings

logger = logging.getLogger(__name__)

EMPLOYEE_TOKEN_ALGORITHM = "HS256"
EMPLOYEE_TOKEN_ISSUER = "convo-employee-auth"
EMPLOYEE_TOKEN_TYPE = "employee"
EMPLOYEE_SESSION_TTL_HOURS = 12

_BCRYPT_PREFIXES = ("$2a$", "$2b$", "$2y$")
_HEX_CHARS = frozenset("0123456789abcdefABCDEF")

# Lazily generated CSPRNG key used only when EMPLOYEE_JWT_SECRET is unset
# so production/dev never relies on a hardcoded static fallback secret.
_ephemeral_jwt_secret: str | None = None


def _get_jwt_secret() -> str:
    """Return configured EMPLOYEE_JWT_SECRET or a per-process ephemeral CSPRNG secret."""
    configured = (get_settings().employee_jwt_secret or "").strip()
    if configured:
        return configured

    global _ephemeral_jwt_secret
    if _ephemeral_jwt_secret is None:
        _ephemeral_jwt_secret = secrets.token_urlsafe(32)
        logger.warning(
            "EMPLOYEE_JWT_SECRET is not set; using an ephemeral per-process "
            "signing secret (employee sessions will invalidate on restart)."
        )
    return _ephemeral_jwt_secret


def is_bcrypt_hash(pin_hash: str) -> bool:
    """Return True if pin_hash looks like a bcrypt modular crypt string."""
    return isinstance(pin_hash, str) and pin_hash.startswith(_BCRYPT_PREFIXES) and len(pin_hash) >= 59


def is_legacy_sha256_hash(pin_hash: str) -> bool:
    """Return True if pin_hash matches the legacy 64-char hex SHA-256 format."""
    return (
        isinstance(pin_hash, str)
        and len(pin_hash) == 64
        and all(ch in _HEX_CHARS for ch in pin_hash)
    )


def needs_pin_rehash(pin_hash: str) -> bool:
    """Return True if an existing stored hash should be upgraded to bcrypt."""
    return not is_bcrypt_hash(pin_hash)


def hash_pin(pin: str) -> str:
    """Hash a PIN using salted bcrypt."""
    if not isinstance(pin, str) or not pin:
        raise ValueError("PIN must be a non-empty string")
    pin_bytes = pin.encode("utf-8")
    if len(pin_bytes) > 72:
        raise ValueError("PIN exceeds bcrypt 72-byte limit")
    return bcrypt.hashpw(pin_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_pin(pin: str, pin_hash: str) -> bool:
    """
    Verify a PIN against a stored bcrypt hash or legacy SHA-256 hex digest.

    Plaintext or malformed stored strings always return False.
    """
    if not isinstance(pin, str) or not pin or not isinstance(pin_hash, str) or not pin_hash:
        return False

    pin_bytes = pin.encode("utf-8")
    if len(pin_bytes) > 72:
        return False

    if is_bcrypt_hash(pin_hash):
        try:
            return bcrypt.checkpw(pin_bytes, pin_hash.encode("utf-8"))
        except ValueError:
            return False

    if is_legacy_sha256_hash(pin_hash):
        candidate = hashlib.sha256(pin_bytes).hexdigest()
        return hmac.compare_digest(candidate, pin_hash.lower())

    return False


def create_employee_token(
    stylist_id: int,
    shop_id: int,
    ttl_hours: int = EMPLOYEE_SESSION_TTL_HOURS,
) -> str:
    """Issue a signed HS256 JWT for an authenticated employee session."""
    if stylist_id <= 0 or shop_id <= 0:
        raise ValueError("stylist_id and shop_id must be positive integers")

    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(stylist_id),
        "stylist_id": int(stylist_id),
        "shop_id": int(shop_id),
        "type": EMPLOYEE_TOKEN_TYPE,
        "iss": EMPLOYEE_TOKEN_ISSUER,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=ttl_hours)).timestamp()),
    }
    return jwt.encode(payload, _get_jwt_secret(), algorithm=EMPLOYEE_TOKEN_ALGORITHM)


def decode_employee_token(
    token: str,
    expected_shop_id: int | None = None,
) -> tuple[int, int] | None:
    """
    Verify an employee JWT and return (stylist_id, shop_id), or None if invalid.

    When expected_shop_id is provided, tokens minted for another shop return None.
    """
    if not isinstance(token, str):
        return None
    stripped = token.strip()
    if not stripped:
        return None

    try:
        payload = jwt.decode(
            stripped,
            _get_jwt_secret(),
            algorithms=[EMPLOYEE_TOKEN_ALGORITHM],
            issuer=EMPLOYEE_TOKEN_ISSUER,
            options={"require": ["exp", "iat", "iss", "sub", "type", "shop_id", "stylist_id"]},
        )
    except jwt.PyJWTError:
        return None

    if payload.get("type") != EMPLOYEE_TOKEN_TYPE:
        return None

    raw_stylist_id = payload.get("stylist_id")
    raw_shop_id = payload.get("shop_id")
    if (
        not isinstance(raw_stylist_id, int)
        or isinstance(raw_stylist_id, bool)
        or raw_stylist_id <= 0
    ):
        return None
    if not isinstance(raw_shop_id, int) or isinstance(raw_shop_id, bool) or raw_shop_id <= 0:
        return None
    if str(payload.get("sub")) != str(raw_stylist_id):
        return None

    if expected_shop_id is not None and raw_shop_id != expected_shop_id:
        return None

    return raw_stylist_id, raw_shop_id


def verify_employee_token(
    token: str,
    expected_shop_id: int | None = None,
) -> tuple[int, int]:
    """
    Verify an employee JWT and raise HTTP 401 if missing, invalid, expired, or wrong shop.
    """
    decoded = decode_employee_token(token)
    if decoded is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token",
        )

    stylist_id, shop_id = decoded
    if expected_shop_id is not None and shop_id != expected_shop_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session not valid for this shop",
        )

    return stylist_id, shop_id


# Backward-compatible function aliases used by existing routes/imports.
create_employee_session = create_employee_token
get_employee_from_token = decode_employee_token
