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
from app.employee_auth import get_employee_from_token
from app.routes_scoped import (
    EmployeeLoginRequest,
    PINVerifyRequest,
    create_employee_session,
    employee_login,
    get_authenticated_stylist,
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


# ────────────────────────────────────────────────────────────────
# 4. owner_chat.py Multi-Tenant shop_id Scoping
# ────────────────────────────────────────────────────────────────


def _make_scalars_execute_result(items: list) -> MagicMock:
    result = MagicMock()
    result.scalars.return_value.all.return_value = items
    return result


@pytest.mark.asyncio
async def test_owner_chat_get_services_context_scopes_services_and_rules():
    from app import owner_chat

    services = [SimpleNamespace(id=101, name="Haircut", price_cents=4500, duration_minutes=45)]
    # Simulated query response includes a cross-tenant rule to verify Python-level guard too
    rules = [
        SimpleNamespace(service_id=101, rule="weekends_only"),
        SimpleNamespace(service_id=999, rule="weekdays_only"),
    ]
    session = AsyncMock()
    session.execute = AsyncMock(
        side_effect=[
            _make_scalars_execute_result(services),
            _make_scalars_execute_result(rules),
        ]
    )

    text = await owner_chat.get_services_context(session, shop_id=42)
    assert "ID 101: Haircut ($45.00, 45 min, rule=weekends_only)" in text
    assert "999" not in text

    svc_stmt = session.execute.await_args_list[0].args[0]
    svc_compiled = svc_stmt.compile()
    assert "services.shop_id =" in str(svc_compiled)
    assert 42 in svc_compiled.params.values()

    rule_stmt = session.execute.await_args_list[1].args[0]
    rule_compiled = rule_stmt.compile()
    rule_sql = str(rule_compiled)
    assert "JOIN services" in rule_sql
    assert "services.shop_id =" in rule_sql
    assert "service_rules.service_id IN" in rule_sql
    assert 42 in rule_compiled.params.values()
    assert [101] in rule_compiled.params.values()


@pytest.mark.asyncio
async def test_owner_chat_get_stylists_context_scopes_stylists_and_specialties():
    from datetime import time as dt_time
    from app import owner_chat

    stylists = [
        SimpleNamespace(id=201, name="Alex", work_start=dt_time(9, 0), work_end=dt_time(17, 0)),
    ]
    specialties = [
        SimpleNamespace(stylist_id=201, tag="fades"),
        SimpleNamespace(stylist_id=888, tag="other-shop-tag"),
    ]
    session = AsyncMock()
    session.execute = AsyncMock(
        side_effect=[
            _make_scalars_execute_result(stylists),
            _make_scalars_execute_result(specialties),
        ]
    )

    text = await owner_chat.get_stylists_context(session, shop_id=42)
    assert "ID 201: Alex (09:00–17:00, specialties=fades)" in text
    assert "other-shop-tag" not in text

    stylist_stmt = session.execute.await_args_list[0].args[0]
    stylist_compiled = stylist_stmt.compile()
    assert "stylists.shop_id =" in str(stylist_compiled)
    assert 42 in stylist_compiled.params.values()

    spec_stmt = session.execute.await_args_list[1].args[0]
    spec_compiled = spec_stmt.compile()
    spec_sql = str(spec_compiled)
    assert "JOIN stylists" in spec_sql
    assert "stylists.shop_id =" in spec_sql
    assert "stylist_specialties.stylist_id IN" in spec_sql
    assert 42 in spec_compiled.params.values()
    assert [201] in spec_compiled.params.values()


@pytest.mark.asyncio
async def test_owner_chat_with_ai_forwards_shop_id_to_call_context_and_queries(monkeypatch):
    from datetime import time as dt_time
    from unittest.mock import patch
    from app import owner_chat

    monkeypatch.setattr(owner_chat.settings, "openai_api_key", "test-openai-key")
    monkeypatch.setattr(owner_chat.settings, "chat_timezone", "America/Phoenix")

    services = [SimpleNamespace(id=301, name="Trim", price_cents=3000, duration_minutes=30)]
    rules = [SimpleNamespace(service_id=301, rule="none")]
    stylists = [SimpleNamespace(id=401, name="Sam", work_start=dt_time(10, 0), work_end=dt_time(18, 0))]
    specialties = []

    session = AsyncMock()
    session.execute = AsyncMock(
        side_effect=[
            _make_scalars_execute_result(services),
            _make_scalars_execute_result(rules),
            _make_scalars_execute_result(stylists),
            _make_scalars_execute_result(specialties),
        ]
    )

    mock_response = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content="Here is what callers asked about."))]
    )
    mock_openai_client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(return_value=mock_response)))
    )

    with (
        patch("app.owner_chat.get_context_for_query", new_callable=AsyncMock, return_value="Customer asked about Saturday availability") as mock_rag,
        patch("app.owner_chat.AsyncOpenAI", return_value=mock_openai_client),
    ):
        res = await owner_chat.owner_chat_with_ai(
            messages=[owner_chat.OwnerChatMessage(role="user", content="What did customers say in past calls?")],
            session=session,
            shop_id=42,
        )

    assert res.reply == "Here is what callers asked about."
    mock_rag.assert_awaited_once()
    assert mock_rag.await_args.kwargs["shop_id"] == 42
    for call in session.execute.await_args_list:
        compiled = call.args[0].compile()
        assert 42 in compiled.params.values()
        assert 1 not in compiled.params.values()
        assert [1] not in compiled.params.values()


@pytest.mark.asyncio
@pytest.mark.parametrize("bad_shop_id", [None, 0, -1, False, True])
async def test_owner_chat_helpers_fail_closed_on_invalid_shop_id(bad_shop_id):
    from app import owner_chat

    session = AsyncMock()

    with pytest.raises(ValueError):
        await owner_chat.get_services_context(session, shop_id=bad_shop_id)
    with pytest.raises(ValueError):
        await owner_chat.get_stylists_context(session, shop_id=bad_shop_id)
    with pytest.raises(ValueError):
        await owner_chat.get_call_context_for_query("any call?", session, shop_id=bad_shop_id)
    with pytest.raises(ValueError):
        await owner_chat.owner_chat_with_ai(
            [owner_chat.OwnerChatMessage(role="user", content="hi")],
            session,
            shop_id=bad_shop_id,
        )

    session.execute.assert_not_awaited()


@pytest.mark.asyncio
async def test_owner_chat_requires_explicit_shop_id_argument():
    from app import owner_chat

    session = AsyncMock()
    with pytest.raises(TypeError):
        await owner_chat.owner_chat_with_ai(
            [owner_chat.OwnerChatMessage(role="user", content="list services")],
            session,
        )
    with pytest.raises(TypeError):
        await owner_chat.get_call_context_for_query("calls today", session)


# ────────────────────────────────────────────────────────────────
# 5. Twilio Signature Verification & Public API Key Enforcement
# ────────────────────────────────────────────────────────────────


def _make_twilio_request(
    *,
    path: str = "/twilio/voice",
    query: str = "",
    proto: str = "https",
    host: str = "api.example.com",
    signature: str | None = None,
) -> MagicMock:
    headers: dict[str, str] = {
        "x-forwarded-proto": proto,
        "x-forwarded-host": host,
    }
    if signature is not None:
        headers["X-Twilio-Signature"] = signature
    req = MagicMock()
    req.headers = headers
    req.url = SimpleNamespace(path=path, query=query, scheme=proto, netloc=host)
    return req


def test_twilio_verify_signature_defaults_to_true():
    from app.core.config import Settings

    assert Settings(_env_file=None).twilio_verify_signature is True


def test_verify_twilio_signature_fails_closed_without_auth_token(monkeypatch):
    from app import voice
    from app.core.config import Settings

    monkeypatch.setattr(voice, "get_settings", lambda: Settings(_env_file=None))
    req = _make_twilio_request(signature="dummy-sig")
    assert voice.verify_twilio_signature(req, {"CallSid": "CA123"}) is False


def test_verify_twilio_signature_enforces_valid_hmac_signature(monkeypatch):
    from twilio.request_validator import RequestValidator
    from app import voice
    from app.core.config import Settings

    auth_token = "unit-test-twilio-auth-token-123456"
    monkeypatch.setattr(
        voice,
        "get_settings",
        lambda: Settings(_env_file=None, TWILIO_AUTH_TOKEN=auth_token),
    )

    form = {"CallSid": "CA123456", "To": "+15550009999"}
    url = "https://api.example.com/twilio/voice?foo=bar"
    valid_sig = RequestValidator(auth_token).compute_signature(url, form)

    # Missing signature -> rejected
    assert voice.verify_twilio_signature(
        _make_twilio_request(path="/twilio/voice", query="foo=bar", signature=None),
        form,
    ) is False

    # Wrong signature -> rejected
    assert voice.verify_twilio_signature(
        _make_twilio_request(path="/twilio/voice", query="foo=bar", signature="bad-signature=="),
        form,
    ) is False

    # Tampered form field -> rejected
    assert voice.verify_twilio_signature(
        _make_twilio_request(path="/twilio/voice", query="foo=bar", signature=valid_sig),
        {"CallSid": "CA999999", "To": "+15550009999"},
    ) is False

    # Valid Twilio signature -> accepted
    assert voice.verify_twilio_signature(
        _make_twilio_request(path="/twilio/voice", query="foo=bar", signature=valid_sig),
        form,
    ) is True

    # Explicitly disabling verification allows unsigned local testing
    monkeypatch.setattr(
        voice,
        "get_settings",
        lambda: Settings(
            _env_file=None,
            TWILIO_AUTH_TOKEN=auth_token,
            TWILIO_VERIFY_SIGNATURE=False,
        ),
    )
    assert voice.verify_twilio_signature(
        _make_twilio_request(path="/twilio/voice", query="foo=bar", signature=None),
        form,
    ) is True


@pytest.mark.asyncio
async def test_twilio_endpoints_reject_unsigned_requests_with_403(monkeypatch):
    from fastapi.testclient import TestClient
    from app import voice
    from app.core.config import Settings
    from app.core.db import get_session
    from app.main import app
    from app.routes_scoped import get_shop_context_from_slug

    monkeypatch.setattr(
        voice,
        "get_settings",
        lambda: Settings(_env_file=None, TWILIO_AUTH_TOKEN="unit-test-twilio-auth-token-123456"),
    )

    mock_session = AsyncMock()

    async def override_session():
        yield mock_session

    async def override_slug_ctx():
        return _make_shop_context(shop_id=17, slug="demo-shop")

    app.dependency_overrides[get_session] = override_session
    app.dependency_overrides[get_shop_context_from_slug] = override_slug_ctx
    try:
        client = TestClient(app)

        resp_voice = client.post("/twilio/voice", data={"CallSid": "CA1", "To": "+15551234567"})
        assert resp_voice.status_code == 403

        resp_gather = client.post("/twilio/gather", data={"CallSid": "CA1", "SpeechResult": "hi"})
        assert resp_gather.status_code == 403

        resp_wa = client.post(
            "/s/demo-shop/webhook/whatsapp",
            data={"From": "whatsapp:+15551234567", "Body": "HELP"},
        )
        assert resp_wa.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_public_route_rejects_omitted_api_key_and_accepts_valid_key(monkeypatch):
    from fastapi.testclient import TestClient
    from app.core.db import get_session
    from app.main import app
    from app.tenancy.context import get_shop_context

    api_key = "unit-test-public-api-key"
    monkeypatch.setenv("PUBLIC_BOOKING_API_KEY", api_key)
    get_settings.cache_clear()

    result = MagicMock()
    result.scalars.return_value.all.return_value = []
    mock_session = AsyncMock()
    mock_session.execute = AsyncMock(return_value=result)

    async def override_session():
        yield mock_session

    async def override_ctx():
        return _make_shop_context(shop_id=17, slug="demo-shop")

    app.dependency_overrides[get_session] = override_session
    app.dependency_overrides[get_shop_context] = override_ctx
    try:
        client = TestClient(app)

        resp_missing = client.get("/public/services")
        assert resp_missing.status_code == 401

        resp_scoped_missing = client.get("/s/demo-shop/public/services")
        assert resp_scoped_missing.status_code == 401

        resp_valid = client.get("/public/services", headers={"X-API-Key": api_key})
        assert resp_valid.status_code == 200
        assert resp_valid.json() == []
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


# ────────────────────────────────────────────────────────────────
# 6. HTML Email Escaping, Safe URLs & Header CRLF Protection
# ────────────────────────────────────────────────────────────────


def test_email_sanitization_primitives():
    from app.emailer import (
        escape_html,
        sanitize_email_header,
        sanitize_http_url,
        validate_email_address_header,
    )

    assert escape_html('<script>alert("xss")</script> & \'single\'') == (
        "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#x27;single&#x27;"
    )
    assert escape_html(None) == ""

    assert sanitize_http_url("https://convo.example.com/s/demo") == "https://convo.example.com/s/demo"
    assert sanitize_http_url("http://localhost:8000/bookings/1/invite") == (
        "http://localhost:8000/bookings/1/invite"
    )
    for bad_url in (
        "javascript:alert(1)",
        "JAVASCRIPT:alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "vbscript:msgbox(1)",
        "//evil.example.com/phish",
        "https://evil.example.com\r\nX-Inject: 1",
        "",
        None,
    ):
        assert sanitize_http_url(bad_url) == ""

    assert sanitize_email_header("Trip\r\nBcc: evil@example.com") == "Trip Bcc: evil@example.com"
    assert sanitize_email_header("Cut & Style\x00\u2028Update") == "Cut & Style Update"

    assert validate_email_address_header("  owner@example.com ") == "owner@example.com"
    for bad_addr in (
        "owner@example.com\r\nBcc: evil@example.com",
        "owner@example.com\nCc: evil@example.com",
        "owner@example.com\x00",
        "   ",
    ):
        with pytest.raises(ValueError):
            validate_email_address_header(bad_addr)


@pytest.mark.asyncio
async def test_cab_notification_emails_escape_html_block_unsafe_urls_and_strip_crlf(monkeypatch):
    from decimal import Decimal
    import uuid
    from unittest.mock import patch
    from app import cab_notifications
    from app.cab_models import CabBookingChannel, CabBookingStatus, CabVehicleType
    from app.cab_notifications import (
        notify_customer_booking_confirmed,
        notify_customer_booking_rejected,
        notify_owner_new_booking,
    )

    monkeypatch.setattr(cab_notifications.settings, "resend_api_key", "test-resend-key")
    monkeypatch.setattr(cab_notifications.settings, "resend_from", "noreply@example.com")
    monkeypatch.setattr(cab_notifications.settings, "public_api_base", "javascript:alert(1)")

    xss_name = '<img src=x onerror=alert("xss")>'
    shop = SimpleNamespace(
        id=42,
        name='<script>alert("shop")</script>',
        slug='shop" onclick="alert(1)',
    )
    booking = SimpleNamespace(
        id=uuid.uuid4(),
        shop_id=42,
        channel=CabBookingChannel.WEB,
        pickup_text="<b>Airport</b>\r\nBcc: evil@example.com",
        drop_text="Hotel & Suites",
        pickup_time=datetime(2026, 7, 1, 14, 30, tzinfo=timezone.utc),
        vehicle_type=CabVehicleType.SEDAN_4,
        flight_number='<script>AA100</script>',
        passengers=2,
        customer_name=xss_name,
        customer_email="customer@example.com",
        customer_phone='"+alert(1)+"',
        distance_miles=Decimal("10.5"),
        duration_minutes=18,
        final_price=Decimal("42.00"),
        status=CabBookingStatus.PENDING,
        rejection_reason='<script>bad()</script> & "quoted"',
    )

    sent_payloads = []

    class DummyResponse:
        def raise_for_status(self):
            return None

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, json=None, headers=None):
            sent_payloads.append(json)
            return DummyResponse()

    def _scalar_result(val):
        r = MagicMock()
        r.scalar_one_or_none.return_value = val
        return r

    with patch("httpx.AsyncClient", DummyClient):
        # 1. Owner new booking notification (unsafe javascript: public_api_base must omit link)
        s1 = AsyncMock()
        s1.execute = AsyncMock(side_effect=[_scalar_result(shop), _scalar_result("owner@example.com")])
        assert await notify_owner_new_booking(s1, booking) is True

        # 2. Customer confirmed notification (valid https public_api_base for coverage)
        monkeypatch.setattr(cab_notifications.settings, "public_api_base", "https://app.example.com")
        s2 = AsyncMock()
        s2.execute = AsyncMock(return_value=_scalar_result(shop))
        assert await notify_customer_booking_confirmed(s2, booking) is True

        # 3. Customer rejected notification
        s3 = AsyncMock()
        s3.execute = AsyncMock(return_value=_scalar_result(shop))
        assert await notify_customer_booking_rejected(s3, booking) is True

    assert len(sent_payloads) == 3

    owner_mail, confirm_mail, reject_mail = sent_payloads
    for payload in sent_payloads:
        assert "\r" not in payload["subject"] and "\n" not in payload["subject"]
        assert "<script>" not in payload["html"]
        assert "<img " not in payload["html"]
        assert "javascript:" not in payload["html"].lower()

    assert "&lt;img src=x onerror=alert(&quot;xss&quot;)&gt;" in owner_mail["html"]
    assert "&lt;b&gt;Airport&lt;/b&gt;" in owner_mail["html"]
    assert "&lt;script&gt;AA100&lt;/script&gt;" in owner_mail["html"]
    assert "href=" not in owner_mail["html"]
    assert "&lt;script&gt;alert(&quot;shop&quot;)&lt;/script&gt;" in confirm_mail["html"]
    assert "&lt;script&gt;bad()&lt;/script&gt; &amp; &quot;quoted&quot;" in reject_mail["html"]

    # Safe HTTPS dashboard URL encodes hostile slug cleanly inside owner HTML
    monkeypatch.setattr(cab_notifications.settings, "public_api_base", "https://app.example.com/")
    owner_html_with_link = cab_notifications.build_owner_new_booking_html(
        booking, shop, "https://app.example.com/"
    )
    assert 'href="https://app.example.com/s/shop%22%20onclick%3D%22alert%281%29/owner/cab/requests/' in owner_html_with_link

    # CRLF inside customer_email must fail closed and send nothing
    bad_booking = SimpleNamespace(**{**booking.__dict__, "customer_email": "c@example.com\r\nBcc: x@y.com"})
    sent_payloads.clear()
    with patch("httpx.AsyncClient", DummyClient):
        s4 = AsyncMock()
        s4.execute = AsyncMock(return_value=_scalar_result(shop))
        assert await notify_customer_booking_confirmed(s4, bad_booking) is False
    assert sent_payloads == []


@pytest.mark.asyncio
async def test_salon_email_builder_and_ics_sender_preserve_plaintext_and_protect_html(monkeypatch):
    from unittest.mock import patch
    from app.core.config import Settings
    from app import emailer

    monkeypatch.setattr(
        emailer,
        "get_settings",
        lambda: Settings(_env_file=None, RESEND_API_KEY="test-key", RESEND_FROM="salon@example.com"),
    )

    safe_html = emailer.build_salon_confirmation_email_html(
        customer_name='<script>alert(1)</script> & Pat',
        service_label='Cut & "Style"',
        stylist_name="Alex 'Ace'",
        start_at_utc="2026-07-01 14:00:00+00:00",
        end_at_utc="2026-07-01 14:45:00+00:00",
        location='<b onclick="x()">Tempe</b>',
        total_cents=5500,
        public_api_base="https://api.example.com",
        booking_id="abc-123",
    )
    assert "<script>" not in safe_html
    assert "&lt;script&gt;alert(1)&lt;/script&gt; &amp; Pat" in safe_html
    assert "Cut &amp; &quot;Style&quot;" in safe_html
    assert "Alex &#x27;Ace&#x27;" in safe_html
    assert "&lt;b onclick=&quot;x()&quot;&gt;Tempe&lt;/b&gt;" in safe_html
    assert '<a href="https://api.example.com/bookings/abc-123/invite">Download calendar invite</a>' in safe_html

    unsafe_html = emailer.build_salon_confirmation_email_html(
        customer_name="Pat",
        service_label="Cut",
        stylist_name="Alex",
        start_at_utc="2026-07-01 14:00:00+00:00",
        end_at_utc="2026-07-01 14:45:00+00:00",
        location="Tempe",
        total_cents=5500,
        public_api_base="javascript:alert(1)",
        booking_id="abc-123",
    )
    assert "href=" not in unsafe_html
    assert "javascript:" not in unsafe_html.lower()

    sent = []

    class DummyResp:
        def raise_for_status(self):
            return None

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, json=None, headers=None):
            sent.append(json)
            return DummyResp()

    raw_ics = "BEGIN:VCALENDAR\nSUMMARY:Cut & Style for O'Brien\nEND:VCALENDAR"
    with patch("httpx.AsyncClient", DummyClient):
        await emailer.send_booking_email_with_ics(
            to_email="pat@example.com",
            subject="Booking confirmed: Cut\r\nBcc: evil@example.com",
            html=safe_html,
            ics_filename="invite\r\n.ics",
            ics_text=raw_ics,
        )

    assert len(sent) == 1
    assert sent[0]["subject"] == "Booking confirmed: Cut Bcc: evil@example.com"
    assert sent[0]["attachments"][0]["filename"] == "invite .ics"

    # Plain-text ICS must NOT be HTML-escaped
    import base64
    decoded_ics = base64.b64decode(sent[0]["attachments"][0]["content"]).decode("utf-8")
    assert decoded_ics == raw_ics

    # CRLF in recipient header must fail closed
    with pytest.raises(ValueError):
        with patch("httpx.AsyncClient", DummyClient):
            await emailer.send_booking_email_with_ics(
                to_email="pat@example.com\r\nBcc: evil@example.com",
                subject="Subject",
                html=safe_html,
                ics_filename="invite.ics",
                ics_text=raw_ics,
            )


# ============================================================================
# 7. Step 5b Onboarding Auth, Legacy /owner Cleanup, Scoped Routes, Upload Guard
# ============================================================================

def _step5b_client(monkeypatch, mock_db_session, *, user_id: str | None = None, shop_context=None):
    """Create a TestClient with mocked DB session, optional mocked Clerk user, and optional shop slug context."""
    from fastapi.testclient import TestClient
    from app.core.db import get_session
    from app.main import app

    def _fake_verify(token: str):
        if user_id and token == f"jwt-{user_id}":
            return {"sub": user_id}
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    monkeypatch.setattr("app.clerk_auth.verify_clerk_token", _fake_verify)

    async def _override_session():
        yield mock_db_session

    app.dependency_overrides[get_session] = _override_session
    if shop_context is not None:
        from app.routes_scoped import get_shop_context_from_slug

        async def _override_shop_ctx():
            return shop_context

        app.dependency_overrides[get_shop_context_from_slug] = _override_shop_ctx

    return TestClient(app)


def test_onboarding_endpoints_enforce_clerk_jwt_and_ownership(monkeypatch):
    from unittest.mock import patch
    from app.main import app
    from app.models import Shop, ShopMember, ShopMemberRole

    created_objects = []

    def _no_conflict():
        res = MagicMock()
        res.scalar_one_or_none.return_value = None
        res.scalars.return_value.all.return_value = []
        return res

    session = AsyncMock()
    session.execute = AsyncMock(side_effect=[_no_conflict(), _no_conflict()])

    def _add(obj):
        if isinstance(obj, Shop) and getattr(obj, "id", None) is None:
            obj.id = 101
            obj.timezone = obj.timezone or "America/Phoenix"
        created_objects.append(obj)

    session.add = MagicMock(side_effect=_add)
    session.flush = AsyncMock()
    session.commit = AsyncMock()
    session.refresh = AsyncMock()

    client = _step5b_client(monkeypatch, session, user_id="user_alpha")
    try:
        # 1. Unauthenticated requests rejected with 401
        assert client.post("/shops", json={"name": "Studio Alpha"}).status_code == 401
        assert client.get("/users/user_alpha/shops").status_code == 401

        # 2. Mismatched owner_user_id rejected with 403
        mismatch_resp = client.post(
            "/shops",
            json={"name": "Studio Alpha", "owner_user_id": "user_beta"},
            headers={"Authorization": "Bearer jwt-user_alpha"},
        )
        assert mismatch_resp.status_code == 403

        # 3. Omitting owner_user_id defaults ownership & audit actor to authenticated JWT user
        create_resp = client.post(
            "/shops",
            json={"name": "Studio Alpha"},
            headers={"Authorization": "Bearer jwt-user_alpha"},
        )
        assert create_resp.status_code == 201
        members = [obj for obj in created_objects if isinstance(obj, ShopMember)]
        assert len(members) == 1
        assert members[0].user_id == "user_alpha"
        assert members[0].role == ShopMemberRole.OWNER.value

        # 4. Cross-user GET /users/{other}/shops rejected with 403
        assert (
            client.get(
                "/users/user_beta/shops",
                headers={"Authorization": "Bearer jwt-user_alpha"},
            ).status_code
            == 403
        )

        # 5. Self GET /users/{me}/shops returns 200 and GET /shops/{slug} remains public
        list_res = MagicMock()
        demo_shop = Shop(id=101, name="Studio Alpha", slug="studio-alpha", timezone="America/Phoenix")
        list_res.scalars.return_value.all.return_value = [demo_shop]
        slug_res = MagicMock()
        slug_res.scalar_one_or_none.return_value = demo_shop
        session.execute = AsyncMock(side_effect=[list_res, slug_res])

        self_resp = client.get(
            "/users/user_alpha/shops",
            headers={"Authorization": "Bearer jwt-user_alpha"},
        )
        assert self_resp.status_code == 200
        assert self_resp.json()[0]["slug"] == "studio-alpha"

        with patch("app.clerk_auth.verify_clerk_token", side_effect=AssertionError("public lookup must not verify JWT")):
            public_resp = client.get("/shops/studio-alpha")
            assert public_resp.status_code == 200
            assert public_resp.json()["slug"] == "studio-alpha"
    finally:
        app.dependency_overrides.clear()


def test_legacy_unauthenticated_owner_routes_removed_and_only_deprecated_ai_remain():
    from app.main import app

    registered = {(route.path, method) for route in app.routes for method in (getattr(route, "methods", None) or [])}
    removed_routes = [
        ("/owner/call-summaries", "GET"),
        ("/owner/search", "POST"),
        ("/owner/rag-metrics", "GET"),
        ("/owner/suggested-prompts", "GET"),
        ("/owner/ingest-call", "POST"),
        ("/owner/promos", "POST"),
        ("/owner/promos", "GET"),
        ("/owner/promos/{promo_id}", "PATCH"),
        ("/owner/promos/{promo_id}", "DELETE"),
        ("/owner/schedule", "GET"),
        ("/owner/stylists/{stylist_id}/time_off", "GET"),
        ("/owner/bookings/reschedule", "POST"),
        ("/owner/bookings/cancel", "POST"),
        ("/owner/analytics/summary", "GET"),
        ("/owner/analytics/insights", "POST"),
    ]
    for path, method in removed_routes:
        assert (path, method) not in registered

    remaining_legacy_owner = {
        route.path: bool(getattr(route, "deprecated", False))
        for route in app.routes
        if route.path == "/owner" or route.path.startswith("/owner/")
    }
    assert remaining_legacy_owner == {
        "/owner/chat": True,
        "/owner/ask": True,
        "/owner/ask/enhanced": True,
    }


def test_new_scoped_time_off_and_analytics_insights_enforce_auth_and_tenant_scope(monkeypatch):
    from unittest.mock import patch
    from app.main import app
    from app import routes_scoped
    from app.models import ShopMember, ShopMemberRole, Stylist, TimeOffBlock

    ctx = _make_shop_context(shop_id=55, slug="studio-55")
    session = AsyncMock()
    client = _step5b_client(monkeypatch, session, user_id="owner_55", shop_context=ctx)
    try:
        # 1. Missing JWT fails with 401
        assert client.get("/s/studio-55/owner/stylists/9/time_off").status_code == 401
        assert (
            client.post(
                "/s/studio-55/owner/analytics/insights",
                json={"analytics": {}, "business_context": {"business_type": "salon"}},
            ).status_code
            == 401
        )

        # 2. Employee role rejected with 403
        emp_res = MagicMock()
        emp_res.scalar_one_or_none.return_value = ShopMember(shop_id=55, user_id="emp_55", role=ShopMemberRole.EMPLOYEE.value)
        emp_client = _step5b_client(monkeypatch, session, user_id="emp_55", shop_context=ctx)
        session.execute = AsyncMock(return_value=emp_res)
        assert (
            emp_client.get(
                "/s/studio-55/owner/stylists/9/time_off",
                headers={"Authorization": "Bearer jwt-emp_55"},
            ).status_code
            == 403
        )

        # Re-bind owner client
        client = _step5b_client(monkeypatch, session, user_id="owner_55", shop_context=ctx)
        owner_res = MagicMock()
        owner_res.scalar_one_or_none.return_value = ShopMember(shop_id=55, user_id="owner_55", role=ShopMemberRole.OWNER.value)

        # 3. Cross-tenant stylist ID returns 404
        missing_stylist = MagicMock()
        missing_stylist.scalar_one_or_none.return_value = None
        session.execute = AsyncMock(side_effect=[owner_res, missing_stylist])
        assert (
            client.get(
                "/s/studio-55/owner/stylists/999/time_off",
                headers={"Authorization": "Bearer jwt-owner_55"},
            ).status_code
            == 404
        )

        # 4. In-shop stylist returns formatted time off
        stylist_res = MagicMock()
        stylist_res.scalar_one_or_none.return_value = Stylist(id=9, shop_id=55, name="Alex", active=True)
        block = TimeOffBlock(
            id=1,
            stylist_id=9,
            start_at_utc=datetime(2026, 7, 1, 16, 0, tzinfo=timezone.utc),
            end_at_utc=datetime(2026, 7, 1, 18, 0, tzinfo=timezone.utc),
            reason="Doctor",
        )
        blocks_res = MagicMock()
        blocks_res.scalars.return_value.all.return_value = [block]
        session.execute = AsyncMock(side_effect=[owner_res, stylist_res, blocks_res])

        time_off_resp = client.get(
            "/s/studio-55/owner/stylists/9/time_off?tz_offset_minutes=0",
            headers={"Authorization": "Bearer jwt-owner_55"},
        )
        assert time_off_resp.status_code == 200
        assert time_off_resp.json() == [
            {"start_time": "16:00", "end_time": "18:00", "date": "2026-07-01", "reason": "Doctor"}
        ]

        # 5. Scoped analytics insights computes shop stats for ctx.shop_id and returns AI response
        def _scalar_num(val: int):
            r = MagicMock()
            r.scalar.return_value = val
            return r

        session.execute = AsyncMock(
            side_effect=[
                owner_res,
                _scalar_num(12),
                _scalar_num(10),
                _scalar_num(45000),
                _scalar_num(3),
                _scalar_num(5),
            ]
        )
        captured_prompts = []

        class DummyResp:
            def raise_for_status(self):
                return None

            def json(self):
                return {
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "executive_summary": ["12 bookings recorded."],
                                        "anomalies": [],
                                        "insights": [],
                                        "recommendations": [],
                                        "questions_for_owner": [],
                                    }
                                )
                            }
                        }
                    ]
                }

        class DummyClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, exc_type, exc, tb):
                return False

            async def post(self, url, headers=None, json=None):
                captured_prompts.append(json)
                return DummyResp()

        monkeypatch.setattr(routes_scoped.settings, "openai_api_key", "test-openai-key")
        with patch("app.routes_scoped.httpx.AsyncClient", DummyClient):
            insights_resp = client.post(
                "/s/studio-55/owner/analytics/insights",
                json={"analytics": {}, "business_context": {"business_type": "salon"}},
                headers={"Authorization": "Bearer jwt-owner_55"},
            )
        assert insights_resp.status_code == 200
        assert insights_resp.json()["executive_summary"] == ["12 bookings recorded."]
        prompt_text = captured_prompts[0]["messages"][1]["content"]
        assert '"shop_id": 55' in prompt_text
        assert '"total_bookings": 12' in prompt_text
    finally:
        app.dependency_overrides.clear()


def test_style_image_upload_hardening(monkeypatch):
    from unittest.mock import patch
    from fastapi.testclient import TestClient
    from app import main as app_main

    app_main.reset_style_upload_rate_limiter()
    monkeypatch.setattr(app_main.settings, "cloudinary_cloud_name", "demo-cloud")
    monkeypatch.setattr(app_main.settings, "cloudinary_upload_preset", "demo-preset")
    monkeypatch.setattr(app_main.settings, "cloudinary_api_key", "demo-key")

    class DummyResp:
        status_code = 200

        def json(self):
            return {"secure_url": "https://res.cloudinary.com/demo/image/upload/style.png"}

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, data=None, files=None):
            return DummyResp()

    valid_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    client = TestClient(app_main.app)

    # 1. Spoofed bytes with image/png Content-Type -> 400
    spoof_resp = client.post(
        "/uploads/style-image",
        files={"file": ("evil.png", b"<svg><script>alert(1)</script></svg>", "image/png")},
    )
    assert spoof_resp.status_code == 400

    # 2. Unsupported MIME type -> 400
    bad_type_resp = client.post(
        "/uploads/style-image",
        files={"file": ("evil.svg", b"<svg/>", "image/svg+xml")},
    )
    assert bad_type_resp.status_code == 400

    # 3. Payload larger than 5 MB -> 413
    oversized_payload = valid_png + b"A" * (5 * 1024 * 1024)
    large_resp = client.post(
        "/uploads/style-image",
        files={"file": ("huge.png", oversized_payload, "image/png")},
    )
    assert large_resp.status_code == 413

    # 4. Valid guest upload (no auth) succeeds & rate-limits past 15 calls in 60s window
    app_main.reset_style_upload_rate_limiter()
    with patch("app.main.httpx.AsyncClient", DummyClient):
        for i in range(15):
            ok_resp = client.post(
                "/uploads/style-image",
                files={"file": ("style.png", valid_png, "image/png")},
            )
            assert ok_resp.status_code == 200, f"request {i} failed unexpectedly"
            assert ok_resp.json()["image_url"].startswith("https://res.cloudinary.com/")

        limited_resp = client.post(
            "/uploads/style-image",
            files={"file": ("style.png", valid_png, "image/png")},
        )
        assert limited_resp.status_code == 429
        assert "Retry-After" in limited_resp.headers
    app_main.reset_style_upload_rate_limiter()


# ============================================================================
# 8. Step 6 Scoped Stylist PIN Management & Legacy Root Pin Removal
# ============================================================================

def test_legacy_root_stylist_pin_routes_removed():
    from fastapi.routing import APIRoute
    from app.main import app

    registered = {
        (method, route.path)
        for route in app.routes
        if isinstance(route, APIRoute)
        for method in (route.methods or [])
    }

    assert ("POST", "/stylists/{stylist_id}/pin") not in registered
    assert ("DELETE", "/stylists/{stylist_id}/pin") not in registered
    assert ("GET", "/stylists/{stylist_id}/pin-status") not in registered

    assert ("POST", "/s/{slug}/stylists/{stylist_id}/pin") in registered
    assert ("DELETE", "/s/{slug}/stylists/{stylist_id}/pin") in registered
    assert ("GET", "/s/{slug}/stylists/{stylist_id}/pin-status") in registered


def test_scoped_stylist_pin_management_enforces_auth_rbac_tenant_and_bcrypt(monkeypatch):
    from app.main import app
    from app.models import ShopMember, ShopMemberRole, Stylist

    ctx = _make_shop_context(shop_id=66, slug="studio-66")
    session = AsyncMock()
    session.commit = AsyncMock()
    client = _step5b_client(monkeypatch, session, user_id="owner_66", shop_context=ctx)
    try:
        # 1. Unauthenticated requests fail with 401
        assert client.get("/s/studio-66/stylists/9/pin-status").status_code == 401
        assert client.post("/s/studio-66/stylists/9/pin", json={"pin": "4829"}).status_code == 401
        assert client.delete("/s/studio-66/stylists/9/pin").status_code == 401

        # 2. Non-member and EMPLOYEE role rejected with 403 across all three routes
        for role_member in (
            None,
            ShopMember(shop_id=66, user_id="emp_66", role=ShopMemberRole.EMPLOYEE.value),
        ):
            role_res = MagicMock()
            role_res.scalar_one_or_none.return_value = role_member
            session.execute = AsyncMock(return_value=role_res)
            uid = role_member.user_id if role_member else "stranger_66"
            restricted_client = _step5b_client(monkeypatch, session, user_id=uid, shop_context=ctx)
            headers = {"Authorization": f"Bearer jwt-{uid}"}
            assert restricted_client.get("/s/studio-66/stylists/9/pin-status", headers=headers).status_code == 403
            assert restricted_client.post("/s/studio-66/stylists/9/pin", json={"pin": "4829"}, headers=headers).status_code == 403
            assert restricted_client.delete("/s/studio-66/stylists/9/pin", headers=headers).status_code == 403

        # 3. Cross-tenant / missing stylist returns 404 for both OWNER and MANAGER
        missing_stylist = MagicMock()
        missing_stylist.scalar_one_or_none.return_value = None
        owner_res = MagicMock()
        owner_res.scalar_one_or_none.return_value = ShopMember(
            shop_id=66, user_id="owner_66", role=ShopMemberRole.OWNER.value
        )
        manager_res = MagicMock()
        manager_res.scalar_one_or_none.return_value = ShopMember(
            shop_id=66, user_id="mgr_66", role=ShopMemberRole.MANAGER.value
        )
        for uid, role_r in (("owner_66", owner_res), ("mgr_66", manager_res)):
            c = _step5b_client(monkeypatch, session, user_id=uid, shop_context=ctx)
            hdr = {"Authorization": f"Bearer jwt-{uid}"}
            session.execute = AsyncMock(side_effect=[role_r, missing_stylist])
            assert c.get("/s/studio-66/stylists/999/pin-status", headers=hdr).status_code == 404
            session.execute = AsyncMock(side_effect=[role_r, missing_stylist])
            assert c.post("/s/studio-66/stylists/999/pin", json={"pin": "4829"}, headers=hdr).status_code == 404
            session.execute = AsyncMock(side_effect=[role_r, missing_stylist])
            assert c.delete("/s/studio-66/stylists/999/pin", headers=hdr).status_code == 404

        # Re-bind owner client for PIN lifecycle validation
        client = _step5b_client(monkeypatch, session, user_id="owner_66", shop_context=ctx)
        owner_headers = {"Authorization": "Bearer jwt-owner_66"}

        # 4. Invalid PIN formats rejected with 422 before hitting DB
        for bad_pin in ("123", "123456789", "abcd", "12 3"):
            assert client.post("/s/studio-66/stylists/9/pin", json={"pin": bad_pin}, headers=owner_headers).status_code == 422

        # 5. Valid POST stores salted bcrypt hash (never plaintext/SHA-256), GET omits pin_hash, DELETE clears PIN
        stylist = Stylist(id=9, shop_id=66, name="Alex", active=True, pin_hash=None, pin_set_at_utc=None)
        stylist_res = MagicMock()
        stylist_res.scalar_one_or_none.return_value = stylist

        session.execute = AsyncMock(side_effect=[owner_res, stylist_res])
        set_resp = client.post("/s/studio-66/stylists/9/pin", json={"pin": "4829"}, headers=owner_headers)
        assert set_resp.status_code == 200
        set_body = set_resp.json()
        assert "pin_hash" not in set_body
        assert set_body["has_pin"] is True
        assert set_body["pin_set_at"] is not None
        assert session.commit.await_count == 1
        assert stylist.pin_hash is not None
        assert stylist.pin_hash != "4829"
        assert employee_auth.is_bcrypt_hash(stylist.pin_hash)
        assert not employee_auth.is_legacy_sha256_hash(stylist.pin_hash)
        assert verify_pin("4829", stylist.pin_hash) is True

        session.execute = AsyncMock(side_effect=[owner_res, stylist_res])
        status_resp = client.get("/s/studio-66/stylists/9/pin-status", headers=owner_headers)
        assert status_resp.status_code == 200
        status_body = status_resp.json()
        assert "pin_hash" not in status_body
        assert status_body == {
            "stylist_id": 9,
            "stylist_name": "Alex",
            "has_pin": True,
            "pin_set_at": stylist.pin_set_at_utc.isoformat(),
        }

        session.execute = AsyncMock(side_effect=[owner_res, stylist_res])
        del_resp = client.delete("/s/studio-66/stylists/9/pin", headers=owner_headers)
        assert del_resp.status_code == 200
        del_body = del_resp.json()
        assert "pin_hash" not in del_body
        assert del_body["has_pin"] is False
        assert del_body["pin_set_at"] is None
        assert stylist.pin_hash is None
        assert stylist.pin_set_at_utc is None
        assert session.commit.await_count == 2

        session.execute = AsyncMock(side_effect=[owner_res, stylist_res])
        cleared_status_resp = client.get("/s/studio-66/stylists/9/pin-status", headers=owner_headers)
        assert cleared_status_resp.status_code == 200
        assert cleared_status_resp.json() == {
            "stylist_id": 9,
            "stylist_name": "Alex",
            "has_pin": False,
            "pin_set_at": None,
        }
    finally:
        app.dependency_overrides.clear()
