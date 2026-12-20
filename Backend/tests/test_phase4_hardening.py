"""
DB-free unit tests for Phase 4 Step 9 hardening in app.main:
- Clerk JWT authentication and owner/manager RBAC on legacy /owner/* AI endpoints
- Explicit ShopContext + shop_id forwarding when chat_endpoint invokes eligible_promo
"""

import sys
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

# Allow running from repo root or Backend/
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.chat import ChatResponse
from app.core.db import get_session
from app.main import app
from app.models import ShopMember, ShopMemberRole
from app.owner_chat import OwnerChatResponse
from app.rag import RAGResponse
from app.rag_enhanced import RAGMetrics
from app.tenancy import ShopContext, get_shop_context

OWNER_ENDPOINTS = [
    ("/owner/chat", {"messages": [{"role": "user", "content": "list services"}]}),
    ("/owner/ask", {"question": "What did callers ask about today?"}),
    ("/owner/ask/enhanced", {"question": "What did callers ask about today?"}),
]


def _make_mock_session() -> AsyncMock:
    """Create a mock AsyncSession whose execute/scalars/scalar_one_or_none return empty results."""
    execute_result = MagicMock()
    execute_result.scalars.return_value.all.return_value = []
    execute_result.scalar_one_or_none.return_value = None

    session = AsyncMock()
    session.execute = AsyncMock(return_value=execute_result)
    session.add = MagicMock()
    session.flush = AsyncMock()
    session.commit = AsyncMock()
    return session


def _make_shop_context(shop_id: int = 42, slug: str = "demo-salon") -> ShopContext:
    return ShopContext(
        shop_id=shop_id,
        shop_slug=slug,
        shop_name="Demo Salon",
        timezone="America/Phoenix",
    )


@contextmanager
def _auth_patches(user_id: str, member: ShopMember | None):
    """Mock synchronous Clerk token verification and async shop membership lookup."""
    with (
        patch("app.clerk_auth.verify_clerk_token", MagicMock(return_value={"sub": user_id})),
        patch("app.auth.get_shop_member", AsyncMock(return_value=member)),
    ):
        yield


@contextmanager
def _test_client_with_overrides(ctx: ShopContext | None = None):
    """Yield a TestClient with DB session and ShopContext dependencies overridden cleanly."""
    active_ctx = ctx or _make_shop_context()
    mock_session = _make_mock_session()

    async def override_session():
        yield mock_session

    async def override_ctx():
        return active_ctx

    app.dependency_overrides[get_session] = override_session
    app.dependency_overrides[get_shop_context] = override_ctx
    try:
        yield TestClient(app), active_ctx, mock_session
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("path,payload", OWNER_ENDPOINTS)
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"X-User-Id": "spoofed-legacy-user"},
        {"Authorization": "Token not-bearer"},
    ],
)
def test_legacy_owner_ai_endpoints_require_bearer_jwt(path, payload, headers):
    """Missing Bearer JWT or X-User-Id-only spoofing must fail with 401."""
    with _test_client_with_overrides() as (client, _, _):
        resp = client.post(path, json=payload, headers=headers)

    assert resp.status_code == 401


@pytest.mark.parametrize("path,payload", OWNER_ENDPOINTS)
@pytest.mark.parametrize(
    "user_id,member_factory",
    [
        ("user_nonmember", lambda shop_id: None),
        (
            "user_employee",
            lambda shop_id: ShopMember(
                shop_id=shop_id,
                user_id="user_employee",
                role=ShopMemberRole.EMPLOYEE.value,
            ),
        ),
    ],
)
def test_legacy_owner_ai_endpoints_block_non_members_and_employees(
    path, payload, user_id, member_factory
):
    """Authenticated Clerk users without OWNER/MANAGER role must receive 403."""
    with _test_client_with_overrides() as (client, ctx, _):
        member = member_factory(ctx.shop_id)
        with _auth_patches(user_id, member):
            resp = client.post(
                path,
                json=payload,
                headers={"Authorization": "Bearer fake-clerk-jwt"},
            )

    assert resp.status_code == 403


@pytest.mark.parametrize("role", [ShopMemberRole.OWNER, ShopMemberRole.MANAGER])
def test_legacy_owner_chat_allows_owner_and_manager_with_shop_scope(role):
    """OWNER and MANAGER roles succeed on POST /owner/chat with tenant shop_id."""
    user_id = f"user_{role.value.lower()}"
    with _test_client_with_overrides(_make_shop_context(shop_id=77, slug="studio-77")) as (
        client,
        ctx,
        _,
    ):
        member = ShopMember(shop_id=ctx.shop_id, user_id=user_id, role=role.value)
        mock_ai = AsyncMock(
            return_value=OwnerChatResponse(reply="Owner assistant ready.", action=None)
        )
        with (
            _auth_patches(user_id, member),
            patch("app.main.owner_chat_with_ai", mock_ai),
        ):
            resp = client.post(
                "/owner/chat",
                json={"messages": [{"role": "user", "content": "Hello!"}]},
                headers={"Authorization": "Bearer valid-clerk-jwt"},
            )

    assert resp.status_code == 200
    assert resp.json()["reply"] == "Owner assistant ready."
    assert mock_ai.await_count == 1
    assert mock_ai.call_args.kwargs["shop_id"] == 77


@pytest.mark.parametrize("role", [ShopMemberRole.OWNER, ShopMemberRole.MANAGER])
def test_legacy_owner_ask_allows_owner_and_manager_and_passes_ctx_shop_id(role):
    """OWNER and MANAGER roles succeed on POST /owner/ask and query ctx.shop_id."""
    user_id = f"user_{role.value.lower()}"
    question = "What did callers ask about today?"
    with _test_client_with_overrides(_make_shop_context(shop_id=88, slug="studio-88")) as (
        client,
        ctx,
        _,
    ):
        member = ShopMember(shop_id=ctx.shop_id, user_id=user_id, role=role.value)
        mock_ask = AsyncMock(
            return_value=RAGResponse(
                answer="Callers asked about hours [1].",
                sources=[],
                has_sufficient_evidence=True,
                query=question,
                chunks_retrieved=2,
                chunks_above_threshold=1,
            )
        )
        with (
            _auth_patches(user_id, member),
            patch("app.rag.ask_with_citations", mock_ask),
        ):
            resp = client.post(
                "/owner/ask",
                json={"question": question},
                headers={"Authorization": "Bearer valid-clerk-jwt"},
            )

    assert resp.status_code == 200
    assert resp.json()["answer"] == "Callers asked about hours [1]."
    assert mock_ask.await_count == 1
    assert mock_ask.call_args.kwargs["shop_id"] == 88


@pytest.mark.parametrize("role", [ShopMemberRole.OWNER, ShopMemberRole.MANAGER])
def test_legacy_owner_ask_enhanced_allows_owner_and_manager_and_passes_ctx_shop_id(role):
    """OWNER and MANAGER roles succeed on POST /owner/ask/enhanced and query ctx.shop_id."""
    user_id = f"user_{role.value.lower()}"
    question = "What did callers ask about today?"
    with _test_client_with_overrides(_make_shop_context(shop_id=99, slug="studio-99")) as (
        client,
        ctx,
        _,
    ):
        member = ShopMember(shop_id=ctx.shop_id, user_id=user_id, role=role.value)
        mock_enhanced = AsyncMock(
            return_value=(
                RAGResponse(
                    answer="Callers asked about weekend hours [1].",
                    sources=[],
                    has_sufficient_evidence=True,
                    query=question,
                    chunks_retrieved=3,
                    chunks_above_threshold=2,
                ),
                RAGMetrics(
                    request_id="req-99",
                    timestamp=datetime.utcnow(),
                    shop_id=ctx.shop_id,
                    original_query=question,
                    has_sufficient_evidence=True,
                ),
            )
        )
        with (
            _auth_patches(user_id, member),
            patch("app.rag_enhanced.enhanced_ask_with_citations", mock_enhanced),
        ):
            resp = client.post(
                "/owner/ask/enhanced",
                json={"question": question},
                headers={"Authorization": "Bearer valid-clerk-jwt"},
            )

    assert resp.status_code == 200
    assert resp.json()["answer"] == "Callers asked about weekend hours [1]."
    assert mock_enhanced.await_count == 1
    assert mock_enhanced.call_args.kwargs["shop_id"] == 99


def test_chat_endpoint_check_promos_passes_explicit_ctx_and_shop_id():
    """chat_endpoint must pass resolved ShopContext and shop_id when calling eligible_promo."""
    with _test_client_with_overrides(_make_shop_context(shop_id=55, slug="promo-shop")) as (
        client,
        ctx,
        _,
    ):
        mock_chat = AsyncMock(
            return_value=ChatResponse(
                reply="Let me check promotions for you.",
                action={
                    "type": "check_promos",
                    "params": {
                        "trigger_point": "AFTER_EMAIL_CAPTURE",
                        "email": "guest@example.com",
                    },
                },
                data=None,
            )
        )
        mock_eligible_promo = AsyncMock(return_value=SimpleNamespace(promo=None))
        with (
            patch("app.main.chat_with_ai", mock_chat),
            patch("app.main.eligible_promo", mock_eligible_promo),
        ):
            resp = client.post(
                "/chat",
                json={
                    "messages": [{"role": "user", "content": "guest@example.com"}],
                    "context": {"session_id": "sess-1", "customer_email": "guest@example.com"},
                },
            )

    assert resp.status_code == 200
    assert mock_eligible_promo.await_count == 1
    call_kwargs = mock_eligible_promo.call_args.kwargs
    assert call_kwargs["ctx"] is ctx
    assert isinstance(call_kwargs["ctx"], ShopContext)
    assert call_kwargs["shop_id"] == 55
