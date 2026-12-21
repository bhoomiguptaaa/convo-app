"""
Clerk Authentication Module - JWT Verification for FastAPI Backend

This module provides JWT token verification using PyJWT with Clerk's JWKS.
It handles:
- Fetching and caching public keys from Clerk's API with a monotonic TTL
- Single-flight locking on cold-cache and post-expiry refreshes
- Key rotation (`kid`-miss refresh gated by cooldown to avoid refresh storms)
- Verifying JWT signatures using RS256, expiration, and issuer

Usage:
    from app.clerk_auth import verify_clerk_token, get_current_user_from_jwt
    from fastapi import Depends

    @router.get("/protected")
    async def protected_route(user_id: str = Depends(get_current_user_from_jwt)):
        return {"user": user_id}
"""

import logging
import re
import threading
import time
from typing import Any, Optional

from fastapi import Header, HTTPException, status
import httpx
import jwt
from jwt import PyJWK

from .core.config import get_settings

logger = logging.getLogger(__name__)

DEFAULT_JWKS_TTL_SECONDS = 3600
MAX_JWKS_TTL_SECONDS = 86400
DEFAULT_JWKS_REFRESH_COOLDOWN_SECONDS = 30
MAX_JWKS_REFRESH_COOLDOWN_SECONDS = 3600

_jwks_lock = threading.Lock()
_cached_jwks: dict[str, Any] | None = None
_cached_jwks_fetched_at: float | None = None
_cached_jwks_expires_at: float = 0.0
_last_refresh_attempt_at: float | None = None
_last_refresh_failed_at: float | None = None


def _normalize_clerk_frontend_api(raw: str | None) -> str:
    """Strip whitespace, URL schemes, and trailing slashes from CLERK_FRONTEND_API."""
    cleaned = (raw or "").strip()
    cleaned = re.sub(r"^(?:https?://)+", "", cleaned, flags=re.IGNORECASE)
    return cleaned.rstrip("/")


def _build_clerk_issuer(clerk_frontend_api: str | None) -> str:
    """Build normalized https://<host> issuer URL for Clerk JWT verification."""
    host = _normalize_clerk_frontend_api(clerk_frontend_api)
    return f"https://{host}" if host else ""


def _build_clerk_jwks_url(clerk_frontend_api: str | None) -> str:
    """Build normalized Clerk JWKS endpoint URL from CLERK_FRONTEND_API."""
    issuer = _build_clerk_issuer(clerk_frontend_api)
    return f"{issuer}/.well-known/jwks.json" if issuer else ""


def _resolve_ttl_seconds(settings: Any) -> int:
    """Return a sane positive JWKS cache TTL in seconds."""
    raw = getattr(settings, "clerk_jwks_ttl_seconds", DEFAULT_JWKS_TTL_SECONDS)
    try:
        ttl = int(raw)
    except (TypeError, ValueError):
        return DEFAULT_JWKS_TTL_SECONDS
    if ttl <= 0:
        return DEFAULT_JWKS_TTL_SECONDS
    return min(ttl, MAX_JWKS_TTL_SECONDS)


def _resolve_cooldown_seconds(settings: Any) -> int:
    """Return a sane non-negative cooldown between forced JWKS refreshes."""
    raw = getattr(settings, "clerk_jwks_refresh_cooldown_seconds", DEFAULT_JWKS_REFRESH_COOLDOWN_SECONDS)
    try:
        cooldown = int(raw)
    except (TypeError, ValueError):
        return DEFAULT_JWKS_REFRESH_COOLDOWN_SECONDS
    if cooldown < 0:
        return DEFAULT_JWKS_REFRESH_COOLDOWN_SECONDS
    return min(cooldown, MAX_JWKS_REFRESH_COOLDOWN_SECONDS)


def _validate_jwks_payload(payload: Any) -> dict[str, Any]:
    """Validate that upstream JWKS payload is a dict with a non-empty keys list."""
    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to fetch Clerk JWKS: malformed response payload",
        )
    keys = payload.get("keys")
    if not isinstance(keys, list) or not keys or not all(isinstance(k, dict) for k in keys):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to fetch Clerk JWKS: empty or invalid keys list",
        )
    return payload


def _fetch_jwks_from_clerk(settings: Any) -> dict[str, Any]:
    """Perform a raw HTTP fetch of Clerk JWKS and validate the payload."""
    url = "https://api.clerk.com/v1/jwks"

    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.get(
                url,
                headers={
                    "Authorization": f"Bearer {settings.clerk_secret_key}",
                    "User-Agent": "Convo-Backend/1.0",
                },
            )
            response.raise_for_status()
            jwks_data = _validate_jwks_payload(response.json())
            logger.info("Successfully fetched JWKS from Clerk API")
            return jwks_data
    except HTTPException:
        raise
    except httpx.HTTPStatusError as e:
        error_body = e.response.text if e.response else "No error body"
        logger.error(f"HTTP {e.response.status_code} fetching JWKS: {error_body}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to fetch Clerk JWKS: HTTP Error {e.response.status_code}",
        ) from e
    except Exception as e:
        logger.error(f"Failed to fetch JWKS from Clerk: {e}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to fetch Clerk JWKS: {str(e)}",
        ) from e


def _jwks_contains_kid(jwks_data: dict[str, Any] | None, kid: str) -> bool:
    if not jwks_data:
        return False
    return any(isinstance(k, dict) and k.get("kid") == kid for k in jwks_data.get("keys", []))


def _extract_signing_key(jwks_data: dict[str, Any], kid: str):
    """Extract the cryptographic verification key matching `kid` from JWKS."""
    for key in jwks_data.get("keys", []):
        if isinstance(key, dict) and key.get("kid") == kid:
            return PyJWK.from_dict(key).key
    return None


def clear_jwks_cache() -> None:
    """Clear the cached Clerk JWKS and refresh timestamps (primarily for tests)."""
    global _cached_jwks, _cached_jwks_fetched_at, _cached_jwks_expires_at
    global _last_refresh_attempt_at, _last_refresh_failed_at
    with _jwks_lock:
        _cached_jwks = None
        _cached_jwks_fetched_at = None
        _cached_jwks_expires_at = 0.0
        _last_refresh_attempt_at = None
        _last_refresh_failed_at = None


reset_jwks_cache = clear_jwks_cache


def _get_jwks(*, force_refresh: bool = False, missing_kid: str | None = None) -> dict[str, Any]:
    """Return cached Clerk JWKS or refresh atomically under single-flight locking."""
    global _cached_jwks, _cached_jwks_fetched_at, _cached_jwks_expires_at
    global _last_refresh_attempt_at, _last_refresh_failed_at

    settings = get_settings()
    ttl_seconds = _resolve_ttl_seconds(settings)
    cooldown_seconds = _resolve_cooldown_seconds(settings)

    with _jwks_lock:
        now = time.monotonic()

        # Serve fresh cache on normal requests within TTL.
        if not force_refresh and _cached_jwks is not None and now < _cached_jwks_expires_at:
            return _cached_jwks

        # Re-check inside lock for forced kid-miss in case a concurrent thread refreshed it.
        if force_refresh and missing_kid is not None and _jwks_contains_kid(_cached_jwks, missing_kid):
            return _cached_jwks  # type: ignore[return-value]

        # Enforce cooldown on forced refreshes to block unknown-kid DoS refresh storms.
        if (
            force_refresh
            and _cached_jwks is not None
            and _last_refresh_attempt_at is not None
            and (now - _last_refresh_attempt_at) < cooldown_seconds
        ):
            return _cached_jwks

        # Back off briefly after a failed post-TTL refresh instead of hammering upstream.
        if (
            not force_refresh
            and _cached_jwks is not None
            and now >= _cached_jwks_expires_at
            and _last_refresh_failed_at is not None
            and (now - _last_refresh_failed_at) < cooldown_seconds
        ):
            return _cached_jwks

        _last_refresh_attempt_at = now
        try:
            fresh_jwks = _fetch_jwks_from_clerk(settings)
        except Exception:
            _last_refresh_failed_at = time.monotonic()
            if _cached_jwks is not None:
                logger.warning("Clerk JWKS refresh failed; retaining existing cached keys without extending TTL")
                return _cached_jwks
            raise

        fetched_at = time.monotonic()
        _cached_jwks = fresh_jwks
        _cached_jwks_fetched_at = fetched_at
        _cached_jwks_expires_at = fetched_at + ttl_seconds
        _last_refresh_failed_at = None
        return _cached_jwks


def fetch_clerk_jwks() -> dict[str, Any]:
    """
    Fetch JWKS from Clerk's API using a monotonic TTL and single-flight cache.

    Clerk's JWKS endpoint at api.clerk.com requires the secret key.
    Cached keys expire after `clerk_jwks_ttl_seconds` (default 3600s).

    Returns:
        dict: The JWKS response containing public keys
    """
    return _get_jwks(force_refresh=False)


fetch_clerk_jwks.cache_clear = clear_jwks_cache  # type: ignore[attr-defined]


def verify_clerk_token(token: str) -> dict:
    """
    Verify a Clerk JWT token and return the decoded payload.

    This function:
    1. Extracts and validates the `kid` header before contacting JWKS
    2. Fetches the signing keys from Clerk's TTL-cached JWKS (refreshing on key rotation)
    3. Verifies the token signature using RS256
    4. Validates the issuer matches your Clerk domain
    5. Validates the token is not expired
    """
    settings = get_settings()
    try:
        # Validate JWT header & kid before fetching JWKS.
        unverified_header = jwt.get_unverified_header(token)
        kid = unverified_header.get("kid")

        if not kid:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token header missing key ID (kid)",
                headers={"WWW-Authenticate": "Bearer"},
            )

        jwks_data = fetch_clerk_jwks()
        signing_key = _extract_signing_key(jwks_data, kid)

        # On missing kid, attempt a cooldown-gated single-flight refresh for key rotation.
        if not signing_key:
            refreshed_jwks = _get_jwks(force_refresh=True, missing_kid=kid)
            signing_key = _extract_signing_key(refreshed_jwks, kid)

        if not signing_key:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"No matching key found for kid: {kid}",
                headers={"WWW-Authenticate": "Bearer"},
            )

        # IMPORTANT: issuer MUST match your Clerk domain for security
        issuer = _build_clerk_issuer(getattr(settings, "clerk_frontend_api", None))

        try:
            unverified_payload = jwt.decode(token, options={"verify_signature": False})
            token_issuer = unverified_payload.get("iss", "MISSING")
            token_user = unverified_payload.get("sub", "MISSING")

            logger.info(f"Incoming JWT - issuer: '{token_issuer}', user_id: '{token_user}'")
            logger.info(f"Expected issuer: '{issuer}'")
        except Exception as e:
            logger.warning(f"Could not decode unverified payload: {e}")

        decoded = jwt.decode(
            token,
            signing_key,
            algorithms=["RS256"],
            issuer=issuer,
            options={
                "verify_signature": True,
                "verify_exp": True,
                "verify_iss": True,
            },
        )

        logger.debug(f"Token verified for user: {decoded.get('sub')}")
        return decoded

    except jwt.ExpiredSignatureError as e:
        logger.warning("Token verification failed: Token has expired")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired",
            headers={"WWW-Authenticate": "Bearer"},
        ) from e

    except jwt.InvalidTokenError as e:
        logger.warning(f"Token verification failed: {str(e)}")
        try:
            unverified = jwt.decode(token, options={"verify_signature": False})
            expected_issuer = _build_clerk_issuer(getattr(settings, "clerk_frontend_api", None))
            logger.warning(f"Token issuer: {unverified.get('iss')}, Expected: {expected_issuer}")
            logger.warning(f"Token sub (user_id): {unverified.get('sub')}")
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from e

    except HTTPException:
        raise

    except Exception as e:
        logger.error(f"Token verification error: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token verification failed: {str(e)}",
            headers={"WWW-Authenticate": "Bearer"},
        ) from e


async def get_current_user_from_jwt(
    authorization: Optional[str] = Header(None),
) -> str:
    """Extract and verify Clerk user ID from JWT Authorization header."""
    if not authorization:
        logger.warning("Authorization header missing")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization header",
            headers={"WWW-Authenticate": "Bearer"},
        )

    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        logger.warning(f"Invalid Authorization header format: {authorization[:20]}...")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Authorization header format. Use: Bearer <token>",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = parts[1]
    payload = verify_clerk_token(token)
    user_id = payload.get("sub")

    if not user_id:
        logger.error("Token verified but missing 'sub' claim")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token: missing user ID claim",
            headers={"WWW-Authenticate": "Bearer"},
        )

    logger.debug(f"Authenticated user: {user_id}")
    return user_id


async def get_optional_user_from_jwt(
    authorization: Optional[str] = Header(None),
) -> Optional[str]:
    """Extract user ID from JWT if present, without requiring it."""
    if not authorization:
        return None

    try:
        return await get_current_user_from_jwt(authorization)
    except HTTPException:
        return None
