"""
DB-free unit tests for Phase 5 Step 1 employee authentication security fixes:
1. Salted bcrypt PIN hashing (with constant-time legacy SHA-256 verification/upgrade)
2. Removal of the 4-digit fallback bypass in scoped_verify_pin (and unset-PIN 401 enforcement)
3. Signed HS256 employee JWTs with shop_id + stylist_id + iss + type + exp verification
"""

from __future__ import annotations

import base64
import hashlib
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import jwt
import pytest
from fastapi import HTTPException

# Allow running from repo root or Backend/
sys.path.insert(0, str(Path(__file__).parent.parent))

from app import employee_auth
from app.core.config import get_settings
from app.routes_scoped import (
    EmployeeLoginRequest,
    PINVerifyRequest,
    create_employee_session,
    employee_login,
    get_authenticated_stylist,
    get_employee_from_token,
    hash_pin,
    scoped_verify_pin,
    verify_pin,
)
from app.tenancy import ShopContext


TEST_JWT_SECRET = "unit-test-only-employee-jwt-signing-secret-32bytes"


@pytest.fixture
def configured_jwt_secret(monkeypatch):
    """Provide an isolated test signing secret and restore settings cache afterwards."""
    monkeypatch.setenv("EMPLOYEE_JWT_SECRET", TEST_JWT_SECRET)
    get_settings.cache_clear()
    yield TEST_JWT_SECRET
    get_settings.cache_clear()


def _make_shop_context(shop_id: int = 17, slug: str = "demo-shop") -> ShopContext:
    return ShopContext(
        shop_id=shop_id,
        shop_slug=slug,
        shop_name="Demo Shop",
        timezone="America/Phoenix",
    )


def _make_mock_session_returning(obj) -> AsyncMock:
    result = MagicMock()
    result.scalar_one_or_none.return_value = obj
    session = AsyncMock()
    session.execute = AsyncMock(return_value=result)
    session.commit = AsyncMock()
    return session


# ────────────────────────────────────────────────────────────────
# 1. bcrypt PIN Hashing & Legacy SHA-256 Upgrade
# ────────────────────────────────────────────────────────────────


def test_hash_pin_uses_salted_bcrypt_and_fits_column():
    pin_a = hash_pin("4829")
    pin_b = hash_pin("4829")

    assert pin_a != pin_b
    assert pin_a.startswith(("$2a$", "$2b$", "$2y$"))
    assert len(pin_a) <= 64
    assert pin_a != hashlib.sha256(b"4829").hexdigest()

    assert verify_pin("4829", pin_a) is True
    assert verify_pin("4829", pin_b) is True
    assert verify_pin("0000", pin_a) is False
    assert verify_pin("", pin_a) is False
    assert verify_pin("4829", "4829") is False


def test_verify_pin_supports_legacy_sha256_and_flags_rehash():
    legacy_hash = hashlib.sha256(b"9137").hexdigest()

    assert employee_auth.is_legacy_sha256_hash(legacy_hash) is True
    assert employee_auth.needs_pin_rehash(legacy_hash) is True
    assert verify_pin("9137", legacy_hash) is True
    assert verify_pin("1234", legacy_hash) is False


@pytest.mark.asyncio
async def test_employee_login_rejects_unset_pin_and_wrong_pin_with_401(configured_jwt_secret):
    ctx = _make_shop_context(shop_id=11)

    no_pin_stylist = SimpleNamespace(id=5, name="Alex", pin_hash=None, pin_set_at_utc=None)
    session_unset = _make_mock_session_returning(no_pin_stylist)
    with pytest.raises(HTTPException) as exc_unset:
        await employee_login(
            EmployeeLoginRequest(stylist_id=5, pin="1234"),
            ctx=ctx,
            session=session_unset,
        )
    assert exc_unset.value.status_code == 401

    hashed_stylist = SimpleNamespace(
        id=5,
        name="Alex",
        pin_hash=hash_pin("7744"),
        pin_set_at_utc=datetime.now(timezone.utc),
    )
    session_wrong = _make_mock_session_returning(hashed_stylist)
    with pytest.raises(HTTPException) as exc_wrong:
        await employee_login(
            EmployeeLoginRequest(stylist_id=5, pin="1234"),
            ctx=ctx,
            session=session_wrong,
        )
    assert exc_wrong.value.status_code == 401


@pytest.mark.asyncio
async def test_employee_login_upgrades_legacy_sha256_pin_to_bcrypt(configured_jwt_secret):
    ctx = _make_shop_context(shop_id=11)
    legacy_sha256 = hashlib.sha256(b"2468").hexdigest()
    stylist = SimpleNamespace(id=9, name="Jordan", pin_hash=legacy_sha256, pin_set_at_utc=None)
    session = _make_mock_session_returning(stylist)

    resp = await employee_login(
        EmployeeLoginRequest(stylist_id=9, pin="2468"),
        ctx=ctx,
        session=session,
    )

    assert len(resp.token.split(".")) == 3
    assert stylist.pin_hash.startswith(("$2a$", "$2b$", "$2y$"))
    assert stylist.pin_hash != legacy_sha256
    assert verify_pin("2468", stylist.pin_hash) is True
    session.commit.assert_awaited_once()


# ────────────────────────────────────────────────────────────────
# 2. scoped_verify_pin Bypass Closure
# ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("pin", ["1234", "0000", "9999", "", "abcd"])
async def test_scoped_verify_pin_rejects_when_pin_not_configured(pin):
    ctx = _make_shop_context(shop_id=21)
    shop_without_pin = SimpleNamespace(id=21, slug="demo-shop", owner_pin=None)
    session = _make_mock_session_returning(shop_without_pin)

    with pytest.raises(HTTPException) as exc_info:
        await scoped_verify_pin(PINVerifyRequest(pin=pin), ctx=ctx, session=session)

    assert exc_info.value.status_code == 401


@pytest.mark.asyncio
async def test_scoped_verify_pin_requires_valid_hash_match():
    ctx = _make_shop_context(shop_id=21)

    # Plaintext stored value must NOT be accepted
    shop_plaintext = SimpleNamespace(id=21, slug="demo-shop", owner_pin="4321")
    with pytest.raises(HTTPException) as exc_plain:
        await scoped_verify_pin(
            PINVerifyRequest(pin="4321"),
            ctx=ctx,
            session=_make_mock_session_returning(shop_plaintext),
        )
    assert exc_plain.value.status_code == 401

    # Valid bcrypt hash accepts matching PIN and rejects wrong PIN
    shop_hashed = SimpleNamespace(id=21, slug="demo-shop", owner_pin_hash=hash_pin("4321"))
    with pytest.raises(HTTPException) as exc_bad:
        await scoped_verify_pin(
            PINVerifyRequest(pin="1111"),
            ctx=ctx,
            session=_make_mock_session_returning(shop_hashed),
        )
    assert exc_bad.value.status_code == 401

    ok_resp = await scoped_verify_pin(
        PINVerifyRequest(pin="4321"),
        ctx=ctx,
        session=_make_mock_session_returning(shop_hashed),
    )
    assert ok_resp == {"valid": True}


# ────────────────────────────────────────────────────────────────
# 3. Signed Employee JWT Verification & Cross-Tenant Isolation
# ────────────────────────────────────────────────────────────────


def test_employee_token_is_signed_jwt_with_expected_claims(configured_jwt_secret):
    token = create_employee_session(stylist_id=7, shop_id=17)

    parts = token.split(".")
    assert len(parts) == 3

    claims = jwt.decode(
        token,
        configured_jwt_secret,
        algorithms=["HS256"],
        issuer=employee_auth.EMPLOYEE_TOKEN_ISSUER,
    )
    assert claims["sub"] == "7"
    assert claims["stylist_id"] == 7
    assert claims["shop_id"] == 17
    assert claims["type"] == "employee"
    assert claims["iss"] == employee_auth.EMPLOYEE_TOKEN_ISSUER
    assert claims["exp"] > claims["iat"]

    assert get_employee_from_token(token) == (7, 17)


@pytest.mark.asyncio
async def test_employee_jwt_verification_succeeds_for_matching_shop(configured_jwt_secret):
    ctx = _make_shop_context(shop_id=17)
    token = create_employee_session(stylist_id=7, shop_id=17)

    stylist_id = await get_authenticated_stylist(ctx=ctx, authorization=f"Bearer {token}")
    assert stylist_id == 7


@pytest.mark.asyncio
async def test_employee_jwt_rejects_tampered_wrong_key_expired_unsigned_and_cross_shop(
    configured_jwt_secret,
):
    ctx_shop_17 = _make_shop_context(shop_id=17)
    ctx_other_shop = _make_shop_context(shop_id=99, slug="other-shop")
    valid_token = create_employee_session(stylist_id=7, shop_id=17)

    # 1. Tampered payload
    header, payload, sig = valid_token.split(".")
    tampered_payload = base64.urlsafe_b64encode(
        json.dumps({"sub": "1", "stylist_id": 1, "shop_id": 17, "type": "employee"}).encode()
    ).rstrip(b"=").decode()
    tampered_token = f"{header}.{tampered_payload}.{sig}"

    # 2. Signed with wrong secret
    wrong_key_token = jwt.encode(
        {
            "sub": "7",
            "stylist_id": 7,
            "shop_id": 17,
            "type": "employee",
            "iss": employee_auth.EMPLOYEE_TOKEN_ISSUER,
            "iat": int(datetime.now(timezone.utc).timestamp()),
            "exp": int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp()),
        },
        "completely-wrong-secret-key",
        algorithm="HS256",
    )

    # 3. Expired token
    expired_token = jwt.encode(
        {
            "sub": "7",
            "stylist_id": 7,
            "shop_id": 17,
            "type": "employee",
            "iss": employee_auth.EMPLOYEE_TOKEN_ISSUER,
            "iat": int((datetime.now(timezone.utc) - timedelta(hours=5)).timestamp()),
            "exp": int((datetime.now(timezone.utc) - timedelta(minutes=1)).timestamp()),
        },
        configured_jwt_secret,
        algorithm="HS256",
    )

    # 4. Unsigned base64 / alg=none token
    unsigned_b64 = base64.urlsafe_b64encode(
        json.dumps({"stylist_id": 7, "shop_id": 17}).encode()
    ).decode()
    alg_none_header = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').rstrip(b"=").decode()
    alg_none_payload = base64.urlsafe_b64encode(
        json.dumps(
            {
                "sub": "7",
                "stylist_id": 7,
                "shop_id": 17,
                "type": "employee",
                "iss": employee_auth.EMPLOYEE_TOKEN_ISSUER,
                "iat": int(datetime.now(timezone.utc).timestamp()),
                "exp": int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp()),
            }
        ).encode()
    ).rstrip(b"=").decode()
    alg_none_token = f"{alg_none_header}.{alg_none_payload}."

    # 5. Wrong type claim
    wrong_type_token = jwt.encode(
        {
            "sub": "7",
            "stylist_id": 7,
            "shop_id": 17,
            "type": "owner",
            "iss": employee_auth.EMPLOYEE_TOKEN_ISSUER,
            "iat": int(datetime.now(timezone.utc).timestamp()),
            "exp": int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp()),
        },
        configured_jwt_secret,
        algorithm="HS256",
    )

    for bad_token in (
        tampered_token,
        wrong_key_token,
        expired_token,
        unsigned_b64,
        alg_none_token,
        wrong_type_token,
        "",
    ):
        assert get_employee_from_token(bad_token) is None
        with pytest.raises(HTTPException) as exc_bad:
            await get_authenticated_stylist(ctx=ctx_shop_17, authorization=f"Bearer {bad_token}")
        assert exc_bad.value.status_code == 401

    # 6. Missing / malformed Authorization header
    for bad_header in (None, "", "Token abc", valid_token):
        with pytest.raises(HTTPException) as exc_hdr:
            await get_authenticated_stylist(ctx=ctx_shop_17, authorization=bad_header)
        assert exc_hdr.value.status_code == 401

    # 7. Cross-tenant reuse: shop 17 token presented to shop 99 must fail with 401
    with pytest.raises(HTTPException) as exc_cross:
        await get_authenticated_stylist(ctx=ctx_other_shop, authorization=f"Bearer {valid_token}")
    assert exc_cross.value.status_code == 401


def test_ephemeral_secret_fallback_works_without_env_and_is_not_static(monkeypatch):
    monkeypatch.setenv("EMPLOYEE_JWT_SECRET", "")
    monkeypatch.setattr(employee_auth, "_ephemeral_jwt_secret", None)
    get_settings.cache_clear()
    try:
        token = create_employee_session(stylist_id=3, shop_id=8)
        assert len(token.split(".")) == 3
        assert get_employee_from_token(token) == (3, 8)
        secret_one = employee_auth._ephemeral_jwt_secret
        assert secret_one is not None and len(secret_one) >= 32

        # Simulating a new process generates a distinct ephemeral secret, invalidating old tokens
        monkeypatch.setattr(employee_auth, "_ephemeral_jwt_secret", None)
        assert get_employee_from_token(token) is None
    finally:
        monkeypatch.setattr(employee_auth, "_ephemeral_jwt_secret", None)
        get_settings.cache_clear()
