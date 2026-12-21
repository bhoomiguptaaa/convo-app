"""
Phase 7: Security Tests

Tests for authentication, RBAC, and audit logging.

Run with:
    export DATABASE_URL="postgresql+asyncpg://localhost:5432/convo_test"
    cd Backend
    pytest tests/test_phase7_security.py -v
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest
from fastapi import HTTPException
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.chat import ChatResponse
from app.models import Shop, ShopMember, ShopMemberRole, AuditLog
from app.owner_chat import OwnerChatResponse


def _bearer_headers(user_id: str) -> dict[str, str]:
    """Build Authorization Bearer header matching the mocked Clerk verifier."""
    return {"Authorization": f"Bearer test-jwt-{user_id}"}


@pytest.fixture
def mock_clerk_auth(monkeypatch):
    """Mock Clerk token verification cleanly without hitting remote JWKS."""
    def _fake_verify_clerk_token(token: str) -> dict[str, str]:
        if token.startswith("test-jwt-"):
            sub = token.removeprefix("test-jwt-").strip()
            if sub:
                return {"sub": sub}
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    monkeypatch.setattr("app.clerk_auth.verify_clerk_token", _fake_verify_clerk_token)


@pytest.fixture
def mock_chat_ai(monkeypatch):
    """Stub AI chat handlers so security tests never call OpenAI over the network."""
    async def _fake_owner_chat(*args, **kwargs):
        return OwnerChatResponse(reply="Mocked owner reply")

    async def _fake_customer_chat(*args, **kwargs):
        return ChatResponse(reply="Mocked customer reply")

    monkeypatch.setattr("app.routes_scoped.owner_chat_with_ai", _fake_owner_chat)
    monkeypatch.setattr("app.routes_scoped.chat_with_ai", _fake_customer_chat)


# ============================================================================
# TEST FIXTURES
# ============================================================================

@pytest.fixture
async def test_shop(async_session: AsyncSession) -> Shop:
    """Create a test shop for Phase 7 tests."""
    shop = Shop(
        name="Phase7 Test Shop",
        slug="phase7-test-shop",
        timezone="America/Phoenix",
        phone_number="+15551234567",
    )
    async_session.add(shop)
    await async_session.flush()
    return shop


@pytest.fixture
async def owner_member(async_session: AsyncSession, test_shop: Shop) -> ShopMember:
    """Create an OWNER membership for the test shop."""
    member = ShopMember(
        shop_id=test_shop.id,
        user_id="test_owner_user",
        role=ShopMemberRole.OWNER.value,
    )
    async_session.add(member)
    await async_session.flush()
    return member


@pytest.fixture
async def manager_member(async_session: AsyncSession, test_shop: Shop) -> ShopMember:
    """Create a MANAGER membership for the test shop."""
    member = ShopMember(
        shop_id=test_shop.id,
        user_id="test_manager_user",
        role=ShopMemberRole.MANAGER.value,
    )
    async_session.add(member)
    await async_session.flush()
    return member


@pytest.fixture
async def employee_member(async_session: AsyncSession, test_shop: Shop) -> ShopMember:
    """Create an EMPLOYEE membership for the test shop."""
    member = ShopMember(
        shop_id=test_shop.id,
        user_id="test_employee_user",
        role=ShopMemberRole.EMPLOYEE.value,
    )
    async_session.add(member)
    await async_session.flush()
    return member


# ============================================================================
# AUTHENTICATION TESTS
# ============================================================================

@pytest.mark.asyncio
async def test_owner_chat_missing_auth_header(client: AsyncClient, test_shop: Shop):
    """
    Test: /s/{slug}/owner/chat without Authorization header => 401 Unauthorized
    """
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Show services"}]
        },
    )
    
    assert response.status_code == 401
    assert "Authentication required" in response.json()["detail"]


@pytest.mark.asyncio
async def test_owner_chat_empty_auth_header(client: AsyncClient, test_shop: Shop):
    """
    Test: /s/{slug}/owner/chat with empty Authorization header => 401 Unauthorized
    """
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Show services"}]
        },
        headers={"Authorization": ""},
    )
    
    assert response.status_code == 401
    assert "Authentication required" in response.json()["detail"]


@pytest.mark.asyncio
async def test_owner_chat_invalid_auth_header_format(client: AsyncClient, test_shop: Shop):
    """
    Test: /s/{slug}/owner/chat with non-Bearer/whitespace Authorization header => 401 Unauthorized
    """
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Show services"}]
        },
        headers={"Authorization": "   "},
    )
    
    assert response.status_code == 401
    assert "Bearer" in response.json()["detail"]


@pytest.mark.asyncio
async def test_owner_chat_invalid_jwt_rejected(
    client: AsyncClient,
    test_shop: Shop,
    mock_clerk_auth,
):
    """
    Test: /s/{slug}/owner/chat with invalid Bearer token => 401 Unauthorized
    """
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Show services"}]
        },
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_owner_chat_legacy_x_user_id_rejected(
    client: AsyncClient,
    test_shop: Shop,
    owner_member: ShopMember,
):
    """
    Regression test: Sending only legacy X-User-Id header (even for an OWNER)
    without a valid Bearer JWT must be rejected with 401 Unauthorized.
    """
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Show services"}]
        },
        headers={"X-User-Id": owner_member.user_id},
    )

    assert response.status_code == 401
    assert "Authentication required" in response.json()["detail"]


# ============================================================================
# AUTHORIZATION (RBAC) TESTS
# ============================================================================

@pytest.mark.asyncio
async def test_owner_chat_non_member_forbidden(
    client: AsyncClient,
    test_shop: Shop,
    mock_clerk_auth,
):
    """
    Test: /s/{slug}/owner/chat with valid JWT but user is NOT a member => 403 Forbidden
    """
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Show services"}]
        },
        headers=_bearer_headers("random_user_not_a_member"),
    )
    
    assert response.status_code == 403
    assert "not a member" in response.json()["detail"]


@pytest.mark.asyncio
async def test_owner_chat_employee_forbidden(
    client: AsyncClient, 
    test_shop: Shop, 
    employee_member: ShopMember,
    mock_clerk_auth,
):
    """
    Test: /s/{slug}/owner/chat with EMPLOYEE role => 403 Forbidden
    
    Only OWNER and MANAGER can access owner chat.
    """
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Show services"}]
        },
        headers=_bearer_headers(employee_member.user_id),
    )
    
    assert response.status_code == 403
    assert "Required role" in response.json()["detail"]
    assert "EMPLOYEE" in response.json()["detail"]  # Shows their current role


@pytest.mark.asyncio
async def test_owner_chat_owner_allowed(
    client: AsyncClient, 
    test_shop: Shop, 
    owner_member: ShopMember,
    mock_clerk_auth,
    mock_chat_ai,
):
    """
    Test: /s/{slug}/owner/chat with OWNER role => 200 OK
    """
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Hello"}]
        },
        headers=_bearer_headers(owner_member.user_id),
    )
    
    assert response.status_code == 200
    data = response.json()
    assert "reply" in data


@pytest.mark.asyncio
async def test_owner_chat_manager_allowed(
    client: AsyncClient, 
    test_shop: Shop, 
    manager_member: ShopMember,
    mock_clerk_auth,
    mock_chat_ai,
):
    """
    Test: /s/{slug}/owner/chat with MANAGER role => 200 OK
    """
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Hello"}]
        },
        headers=_bearer_headers(manager_member.user_id),
    )
    
    assert response.status_code == 200
    data = response.json()
    assert "reply" in data


# ============================================================================
# AUDIT LOGGING TESTS
# ============================================================================

@pytest.mark.asyncio
async def test_create_shop_creates_audit_log(
    client: AsyncClient,
    async_session: AsyncSession,
    mock_clerk_auth,
):
    """
    Test: POST /shops creates both shop_members OWNER row AND audit_logs row
    """
    import uuid
    unique_name = f"Audit Test Shop {uuid.uuid4().hex[:8]}"
    
    response = await client.post(
        "/shops",
        json={
            "name": unique_name,
            "owner_user_id": "audit_test_owner",
            "timezone": "America/New_York",
        },
        headers=_bearer_headers("audit_test_owner"),
    )
    
    assert response.status_code == 201
    data = response.json()
    shop_id = data["id"]
    
    # Verify shop_members OWNER row was created
    member_result = await async_session.execute(
        select(ShopMember).where(
            ShopMember.shop_id == shop_id,
            ShopMember.user_id == "audit_test_owner",
        )
    )
    member = member_result.scalar_one_or_none()
    assert member is not None
    assert member.role == ShopMemberRole.OWNER.value
    
    # Verify audit_logs row was created
    audit_result = await async_session.execute(
        select(AuditLog).where(
            AuditLog.shop_id == shop_id,
            AuditLog.action == "shop.created",
        )
    )
    audit_log = audit_result.scalar_one_or_none()
    assert audit_log is not None
    assert audit_log.actor_user_id == "audit_test_owner"
    assert audit_log.target_type == "shop"
    assert audit_log.target_id == str(shop_id)
    
    # Verify extra_data (no PII!)
    assert audit_log.extra_data is not None
    assert audit_log.extra_data["slug"] == data["slug"]
    assert audit_log.extra_data["name"] == unique_name
    # Should NOT contain phone_number in extra_data (PII protection)
    assert "phone_number" not in audit_log.extra_data


@pytest.mark.asyncio
async def test_owner_chat_creates_audit_log(
    client: AsyncClient, 
    async_session: AsyncSession,
    test_shop: Shop, 
    owner_member: ShopMember,
    mock_clerk_auth,
    mock_chat_ai,
):
    """
    Test: /s/{slug}/owner/chat creates audit log entry
    """
    # Clear any existing audit logs for this shop
    await async_session.execute(
        select(AuditLog).where(AuditLog.shop_id == test_shop.id)
    )
    
    response = await client.post(
        f"/s/{test_shop.slug}/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Show me the services"}]
        },
        headers=_bearer_headers(owner_member.user_id),
    )
    
    assert response.status_code == 200

    audit_result = await async_session.execute(
        select(AuditLog).where(
            AuditLog.shop_id == test_shop.id,
            AuditLog.action == "owner.chat",
            AuditLog.actor_user_id == owner_member.user_id,
        )
    )
    audit_log = audit_result.scalar_one_or_none()

    assert audit_log is not None
    assert audit_log.target_type == "shop"
    assert audit_log.extra_data is not None
    assert audit_log.extra_data["slug"] == test_shop.slug


# ============================================================================
# TENANT ENFORCEMENT TESTS
# ============================================================================

@pytest.mark.asyncio
async def test_public_endpoints_remain_public(client: AsyncClient, mock_clerk_auth):
    """
    Test: GET /shops/{slug} remains PUBLIC while POST /shops and GET /users/{id}/shops require auth
    """
    import uuid
    unique_name = f"Public Test {uuid.uuid4().hex[:8]}"

    # Unauthenticated POST /shops must be rejected
    unauth_create = await client.post(
        "/shops",
        json={"name": unique_name},
    )
    assert unauth_create.status_code == 401

    # Unauthenticated GET /users/{id}/shops must be rejected
    unauth_list = await client.get("/users/public_test_owner/shops")
    assert unauth_list.status_code == 401

    # Authenticated POST /shops succeeds
    create_response = await client.post(
        "/shops",
        json={
            "name": unique_name,
            "owner_user_id": "public_test_owner",
        },
        headers=_bearer_headers("public_test_owner"),
    )
    assert create_response.status_code == 201
    slug = create_response.json()["slug"]

    # Cross-user GET /users/{other}/shops is forbidden
    forbidden_list = await client.get(
        "/users/public_test_owner/shops",
        headers=_bearer_headers("different_user"),
    )
    assert forbidden_list.status_code == 403

    # Self GET /users/{id}/shops succeeds
    self_list = await client.get(
        "/users/public_test_owner/shops",
        headers=_bearer_headers("public_test_owner"),
    )
    assert self_list.status_code == 200
    assert any(s["slug"] == slug for s in self_list.json())

    # GET /shops/{slug} remains public without auth
    get_response = await client.get(f"/shops/{slug}")
    assert get_response.status_code == 200
    assert get_response.json()["name"] == unique_name


@pytest.mark.asyncio
async def test_chat_endpoint_public(
    client: AsyncClient,
    test_shop: Shop,
    mock_chat_ai,
):
    """
    Test: /s/{slug}/chat (customer chat) remains PUBLIC
    
    Customer-facing chat should not require authentication.
    """
    response = await client.post(
        f"/s/{test_shop.slug}/chat",
        json={
            "messages": [{"role": "user", "content": "Hello"}],
        },
    )
    
    assert response.status_code == 200
    assert "reply" in response.json()


@pytest.mark.asyncio
async def test_services_endpoint_public(client: AsyncClient, test_shop: Shop):
    """
    Test: /s/{slug}/services remains PUBLIC
    """
    response = await client.get(f"/s/{test_shop.slug}/services")
    
    assert response.status_code == 200
    data = response.json()
    assert "services" in data
    assert data["shop_slug"] == test_shop.slug


@pytest.mark.asyncio
async def test_shop_not_found_404(client: AsyncClient, mock_clerk_auth):
    """
    Test: /s/{slug}/owner/chat with non-existent shop => 404
    """
    response = await client.post(
        "/s/nonexistent-shop-12345/owner/chat",
        json={
            "messages": [{"role": "user", "content": "Hello"}]
        },
        headers=_bearer_headers("some_user"),
    )
    
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


# ============================================================================
# AUTH MODULE UNIT TESTS
# ============================================================================

@pytest.mark.asyncio
async def test_get_shop_member_found(async_session: AsyncSession, test_shop: Shop, owner_member: ShopMember):
    """Test get_shop_member returns member when exists."""
    from app.auth import get_shop_member
    
    member = await get_shop_member(async_session, test_shop.id, owner_member.user_id)
    
    assert member is not None
    assert member.id == owner_member.id
    assert member.role == ShopMemberRole.OWNER.value


@pytest.mark.asyncio
async def test_get_shop_member_not_found(async_session: AsyncSession, test_shop: Shop):
    """Test get_shop_member returns None for non-member."""
    from app.auth import get_shop_member
    
    member = await get_shop_member(async_session, test_shop.id, "nonexistent_user")
    
    assert member is None


@pytest.mark.asyncio
async def test_assert_shop_scoped_row_success():
    """Test assert_shop_scoped_row passes when shop IDs match."""
    from app.auth import assert_shop_scoped_row
    
    # Should not raise
    assert_shop_scoped_row(123, 123)


@pytest.mark.asyncio
async def test_assert_shop_scoped_row_failure():
    """Test assert_shop_scoped_row raises 403 when shop IDs don't match."""
    from app.auth import assert_shop_scoped_row
    
    with pytest.raises(HTTPException) as exc_info:
        assert_shop_scoped_row(123, 456)
    
    assert exc_info.value.status_code == 403
    assert "different shop" in exc_info.value.detail.lower()


@pytest.mark.asyncio
async def test_log_audit_creates_entry(async_session: AsyncSession, test_shop: Shop):
    """Test log_audit creates audit log entry."""
    from app.auth import log_audit
    
    audit_log = await log_audit(
        async_session,
        actor_user_id="test_actor",
        action="test.action",
        shop_id=test_shop.id,
        target_type="test",
        target_id="123",
        metadata={"key": "value"},
    )
    
    assert audit_log.id is not None
    assert audit_log.actor_user_id == "test_actor"
    assert audit_log.action == "test.action"
    assert audit_log.shop_id == test_shop.id
    assert audit_log.target_type == "test"
    assert audit_log.target_id == "123"
    assert audit_log.extra_data == {"key": "value"}
    assert audit_log.created_at is not None
