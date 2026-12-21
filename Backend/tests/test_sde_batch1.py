"""
DB-free unit tests for zero-credit OpenAI fallbacks and tenant-scoped RFC 5545 .ics export.
"""

from __future__ import annotations

import sys
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from zoneinfo import ZoneInfo

import httpx
import pytest
from fastapi.testclient import TestClient

# Allow running from repo root or Backend/
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.auth import get_current_user_id, get_optional_user_id
from app.chat import ChatMessage, chat_with_ai
from app.core.db import get_session
from app.ics_utils import build_ics_event, escape_ical_text, sanitize_ics_filename
from app.main import app
from app.models import BookingStatus, ShopMemberRole
from app.openai_fallback import (
    OPENAI_UNAVAILABLE_ASK_REPLY,
    OPENAI_UNAVAILABLE_OWNER_REPLY,
    build_deterministic_analytics_insights,
    is_openai_quota_or_auth_error,
)
from app.owner_chat import OwnerChatMessage, owner_chat_with_ai
from app.rag import RetrievedChunk, ask_with_citations
from app.rag_enhanced import RAGConfig, enhanced_ask_with_citations
from app.routes_scoped import get_shop_context_from_slug
from app.tenancy import ShopContext, get_shop_context

LEAK_MARKERS = (
    "insufficient_quota",
    "credit_balance_exhausted",
    "platform.openai.com",
    "billing_hard_limit_reached",
    "invalid_api_key",
)


def _assert_no_upstream_leaks(payload_text: str) -> None:
    lowered = payload_text.lower()
    for marker in LEAK_MARKERS:
        assert marker not in lowered, f"Leaked upstream marker {marker!r} in {payload_text!r}"


def _make_quota_http_error() -> httpx.HTTPStatusError:
    req = httpx.Request("POST", "https://api.openai.com/v1/chat/completions")
    resp = httpx.Response(
        429,
        request=req,
        json={
            "error": {
                "message": (
                    "You exceeded your current quota, please check your plan "
                    "and billing details at https://platform.openai.com/account/billing."
                ),
                "type": "insufficient_quota",
                "code": "insufficient_quota",
            }
        },
    )
    return httpx.HTTPStatusError("429 Too Many Requests", request=req, response=resp)


class _QuotaRateLimitError(Exception):
    status_code = 429
    code = "insufficient_quota"


class _FakeAuthError(Exception):
    status_code = 401
    code = "invalid_api_key"


def _make_ctx(shop_id: int = 2, slug: str = "atelier-studio", name: str = "Atelier Hair Studio") -> ShopContext:
    return ShopContext(
        shop_id=shop_id,
        shop_slug=slug,
        shop_name=name,
        timezone="America/New_York",
        category="salon",
    )


@contextmanager
def _scoped_overrides(
    *,
    ctx: ShopContext,
    session: AsyncMock,
    user_id: str | None = None,
):
    async def override_ctx():
        return ctx

    async def override_session():
        return session

    async def override_user_optional():
        return user_id

    app.dependency_overrides[get_shop_context_from_slug] = override_ctx
    app.dependency_overrides[get_shop_context] = override_ctx
    app.dependency_overrides[get_session] = override_session
    app.dependency_overrides[get_optional_user_id] = override_user_optional
    if user_id:
        async def override_user_req():
            return user_id

        app.dependency_overrides[get_current_user_id] = override_user_req
    try:
        yield
    finally:
        app.dependency_overrides.clear()


# ──────────────────────────────────────────────────────────────────────────────
# 1. OpenAI Quota / Auth Classifier & Fallbacks
# ──────────────────────────────────────────────────────────────────────────────


class TestOpenAIQuotaClassification:
    def test_classifies_quota_http_and_status_errors(self):
        assert is_openai_quota_or_auth_error(_make_quota_http_error()) is True
        assert is_openai_quota_or_auth_error(_QuotaRateLimitError("credit_balance_exhausted")) is True
        assert is_openai_quota_or_auth_error(_FakeAuthError("Incorrect API key")) is True

        wrapped = RuntimeError("outer failure")
        wrapped.__cause__ = _QuotaRateLimitError("rate_limit_exceeded")
        assert is_openai_quota_or_auth_error(wrapped) is True

    def test_does_not_misclassify_regular_value_error(self):
        assert is_openai_quota_or_auth_error(ValueError("invalid booking date")) is False


class TestAnalyticsInsightsFallback:
    def test_deterministic_builder_handles_zero_and_rich_metrics(self):
        empty = build_deterministic_analytics_insights({})
        assert empty["source"] == "deterministic"
        assert len(empty["executive_summary"]) >= 1
        assert len(empty["recommendations"]) >= 1

        rich = build_deterministic_analytics_insights(
            {
                "range_days": 7,
                "bookings_total": 20,
                "completed_count": 15,
                "no_show_count": 4,
                "no_show_rate": 20.0,
                "estimated_revenue_cents": 195000,
                "bookings_delta": -25.0,
                "by_service": [
                    {
                        "service_id": 1,
                        "service_name": "Balayage & Gloss",
                        "bookings": 8,
                        "completed": 7,
                        "no_shows": 1,
                        "no_show_rate": 12.5,
                        "estimated_revenue_cents": 140000,
                    }
                ],
                "by_stylist": [
                    {
                        "stylist_id": 1,
                        "stylist_name": "Elena Rostova",
                        "bookings": 10,
                        "completed": 9,
                        "no_shows": 1,
                        "acknowledgement_rate": 100.0,
                    }
                ],
                "time_distribution": {"morning": 6, "afternoon": 11, "evening": 3},
            }
        )
        assert rich["source"] == "deterministic"
        assert any(a["metric"] == "no_show_rate" for a in rich["anomalies"])
        assert any(a["metric"] == "bookings_total" for a in rich["anomalies"])
        assert any("Balayage & Gloss" in ins["title"] for ins in rich["insights"])

    def test_scoped_analytics_insights_returns_deterministic_on_429_without_leaking(self):
        ctx = _make_ctx()
        owner_member = SimpleNamespace(shop_id=2, user_id="user_owner", role=ShopMemberRole.OWNER)

        session = AsyncMock()
        with (
            _scoped_overrides(ctx=ctx, session=session, user_id="user_owner"),
            patch("app.auth.get_shop_member", AsyncMock(return_value=owner_member)),
            patch(
                "app.routes_scoped._compute_shop_analytics_summary",
                AsyncMock(
                    return_value=SimpleNamespace(
                        model_dump=lambda: {
                            "total_bookings": 12,
                            "confirmed_bookings": 10,
                            "total_revenue_cents": 95000,
                            "active_stylists": 3,
                            "active_services": 5,
                        }
                    )
                ),
            ),
            patch("app.routes_scoped.settings", SimpleNamespace(openai_api_key="sk-test")),
            patch("httpx.AsyncClient.post", AsyncMock(side_effect=_make_quota_http_error())),
        ):
            client = TestClient(app)
            resp = client.post(
                "/s/atelier-studio/owner/analytics/insights",
                json={
                    "analytics": {
                        "range_days": 7,
                        "bookings_total": 12,
                        "completed_count": 10,
                        "no_show_count": 2,
                        "no_show_rate": 16.7,
                        "estimated_revenue_cents": 95000,
                        "by_service": [
                            {
                                "service_name": "Signature Haircut",
                                "bookings": 8,
                                "estimated_revenue_cents": 68000,
                            }
                        ],
                        "by_stylist": [],
                        "time_distribution": {"morning": 3, "afternoon": 7, "evening": 2},
                    },
                    "business_context": {"business_type": "salon", "has_deposits": False, "has_reminders": True},
                },
            )

        assert resp.status_code == 200
        body = resp.json()
        assert body["source"] == "deterministic"
        assert len(body["executive_summary"]) >= 1
        assert len(body["recommendations"]) >= 1
        _assert_no_upstream_leaks(resp.text)


class TestOwnerAndGuestChatFallback:
    @pytest.mark.asyncio
    async def test_owner_chat_resolves_deterministic_queries_on_quota_exhaustion(self):
        session = AsyncMock()
        services_res = MagicMock()
        services_res.scalars.return_value.all.return_value = [
            SimpleNamespace(id=1, name="Signature Haircut", duration_minutes=60, price_cents=8500)
        ]
        stylists_res = MagicMock()
        stylists_res.scalars.return_value.all.return_value = [
            SimpleNamespace(
                id=1,
                name="Elena Rostova",
                work_start=datetime(2026, 1, 1, 9, 0).time(),
                work_end=datetime(2026, 1, 1, 18, 0).time(),
            )
        ]
        empty_res = MagicMock()
        empty_res.scalars.return_value.all.return_value = []

        session.execute = AsyncMock(
            side_effect=[services_res, empty_res, stylists_res, empty_res]
        )

        mock_client = MagicMock()
        mock_client.chat.completions.create = AsyncMock(
            side_effect=_QuotaRateLimitError("You exceeded your current quota (insufficient_quota)")
        )

        with (
            patch("app.owner_chat.settings", SimpleNamespace(openai_api_key="sk-test", chat_timezone="America/New_York")),
            patch("app.owner_chat.AsyncOpenAI", return_value=mock_client),
        ):
            res = await owner_chat_with_ai(
                [OwnerChatMessage(role="user", content="Show me our services")],
                session=session,
                shop_id=2,
            )

        assert res.action == {"type": "list_services", "params": {}}
        _assert_no_upstream_leaks(res.reply)

    @pytest.mark.asyncio
    async def test_owner_chat_general_prompt_without_key_gives_polite_fallback(self):
        session = AsyncMock()
        with patch("app.owner_chat.settings", SimpleNamespace(openai_api_key="", chat_timezone="America/New_York")):
            res = await owner_chat_with_ai(
                [OwnerChatMessage(role="user", content="Write a seasonal newsletter for me")],
                session=session,
                shop_id=2,
            )

        assert res.reply == OPENAI_UNAVAILABLE_OWNER_REPLY
        assert res.action is None
        _assert_no_upstream_leaks(res.reply)

    @pytest.mark.asyncio
    async def test_guest_chat_keeps_deterministic_email_capture_and_falls_back_on_quota(self):
        session = AsyncMock()
        exec_res = MagicMock()
        exec_res.scalars.return_value.all.return_value = []
        session.execute = AsyncMock(return_value=exec_res)

        with patch("app.chat.settings", SimpleNamespace(openai_api_key="", chat_timezone="America/New_York", working_days_list=[0, 1, 2, 3, 4, 5], working_hours_start="09:00", working_hours_end="18:00")):
            # Deterministic email capture stage still prompts cleanly with no OpenAI key
            capture_res = await chat_with_ai(
                [ChatMessage(role="user", content="Hi, my name is Maya")],
                session=session,
                context={"stage": "CAPTURE_EMAIL"},
                shop_id=2,
            )
            assert "email" in capture_res.reply.lower()

        # Simulate OpenAI 429 on free-form message
        mock_client = MagicMock()
        mock_client.chat.completions.create = AsyncMock(
            side_effect=_QuotaRateLimitError("insufficient_quota at https://platform.openai.com/account/billing")
        )
        with (
            patch(
                "app.chat.settings",
                SimpleNamespace(
                    openai_api_key="sk-test",
                    chat_timezone="America/New_York",
                    working_days_list=[0, 1, 2, 3, 4, 5],
                    working_hours_start="09:00",
                    working_hours_end="18:00",
                ),
            ),
            patch("app.chat.get_customer_context", AsyncMock(return_value=None)),
            patch("app.chat.get_services_context", AsyncMock(return_value="- ID 1: Haircut")),
            patch("app.chat.get_stylists_context", AsyncMock(return_value="- ID 1: Elena")),
            patch("app.chat.AsyncOpenAI", return_value=mock_client),
        ):
            fallback_res = await chat_with_ai(
                [ChatMessage(role="user", content="What vibe do you recommend?")],
                session=session,
                context={"stage": "SELECT_SERVICE", "customer_name": "Maya", "customer_email": "maya@example.com"},
                shop_id=2,
            )

        assert fallback_res.action == {"type": "show_services", "params": {}}
        assert "guided booking mode" in fallback_res.reply.lower()
        _assert_no_upstream_leaks(fallback_res.reply)


class TestRagAskFallback:
    @pytest.mark.asyncio
    async def test_ask_with_citations_handles_quota_during_retrieval_and_generation(self):
        session = AsyncMock()
        with (
            patch("app.rag.EMBEDDINGS_ENABLED", True),
            patch(
                "app.rag.search_chunks_with_filters",
                AsyncMock(side_effect=_QuotaRateLimitError("credit_balance_exhausted")),
            ),
        ):
            res = await ask_with_citations(session=session, shop_id=2, question="Any late arrivals?")

        assert res.has_sufficient_evidence is False
        assert res.answer == OPENAI_UNAVAILABLE_ASK_REPLY
        _assert_no_upstream_leaks(res.answer)

        # Now let retrieval return a chunk, then fail during chat completion generation
        chunk = RetrievedChunk(
            id=uuid.uuid4(),
            source_type="call_summary",
            source_id=uuid.uuid4(),
            booking_id=None,
            call_id=None,
            customer_id=None,
            stylist_id=None,
            content="Caller asked about balayage availability.",
            similarity=0.82,
            created_at=datetime.now(timezone.utc),
            chunk_index=0,
        )
        mock_client = MagicMock()
        mock_client.chat.completions.create = AsyncMock(
            side_effect=_FakeAuthError("invalid_api_key")
        )
        with (
            patch("app.rag.EMBEDDINGS_ENABLED", True),
            patch("app.rag.settings", SimpleNamespace(openai_api_key="sk-test")),
            patch("app.rag.search_chunks_with_filters", AsyncMock(return_value=[chunk])),
            patch("app.rag.AsyncOpenAI", return_value=mock_client),
        ):
            res2 = await ask_with_citations(session=session, shop_id=2, question="Balayage feedback?")

        assert res2.has_sufficient_evidence is False
        assert res2.answer == OPENAI_UNAVAILABLE_ASK_REPLY
        _assert_no_upstream_leaks(res2.answer)

    @pytest.mark.asyncio
    async def test_enhanced_ask_handles_quota_during_embedding(self):
        session = AsyncMock()
        with (
            patch("app.rag_enhanced.EMBEDDINGS_ENABLED", True),
            patch(
                "app.rag_enhanced.embed_single",
                AsyncMock(side_effect=_QuotaRateLimitError("insufficient_quota")),
            ),
        ):
            res, _metrics = await enhanced_ask_with_citations(
                session=session,
                shop_id=2,
                question="What did clients ask?",
                config=RAGConfig(enable_query_rewrite=False, enable_cache=False),
            )

        assert res.has_sufficient_evidence is False
        assert res.answer == OPENAI_UNAVAILABLE_ASK_REPLY
        _assert_no_upstream_leaks(res.answer)

        # Also verify EMBEDDINGS_ENABLED=False returns cleanly without TypeError
        with patch("app.rag_enhanced.EMBEDDINGS_ENABLED", False):
            disabled_res, _ = await enhanced_ask_with_citations(
                session=session,
                shop_id=2,
                question="What did clients ask?",
                config=RAGConfig(enable_query_rewrite=False, enable_cache=False),
            )
        assert disabled_res.has_sufficient_evidence is False
        assert disabled_res.chunks_retrieved == 0


# ──────────────────────────────────────────────────────────────────────────────
# 2. RFC 5545 Calendar Export & Tenant-Scoped Endpoint Security
# ──────────────────────────────────────────────────────────────────────────────


class TestRfc5545CalendarExport:
    def test_utc_conversion_est_and_edt_dst(self):
        ny = ZoneInfo("America/New_York")
        # Winter EST (UTC-5): 10:00 EST -> 15:00Z
        winter_start = datetime(2026, 1, 15, 10, 0, tzinfo=ny)
        winter_end = datetime(2026, 1, 15, 11, 0, tzinfo=ny)
        ics_winter = build_ics_event(
            uid="winter-1",
            start_at=winter_start,
            end_at=winter_end,
            summary="Signature Haircut with Elena",
            description="Salon appointment",
            location="Atelier Hair Studio",
            dtstamp=datetime(2026, 1, 1, 12, 0, tzinfo=timezone.utc),
        )
        assert "DTSTART:20260115T150000Z" in ics_winter
        assert "DTEND:20260115T160000Z" in ics_winter
        assert "\r\n" in ics_winter

        # Summer EDT (UTC-4): 10:00 EDT -> 14:00Z
        summer_start = datetime(2026, 7, 15, 10, 0, tzinfo=ny)
        summer_end = datetime(2026, 7, 15, 11, 30, tzinfo=ny)
        ics_summer = build_ics_event(
            uid="summer-1",
            start_at=summer_start,
            end_at=summer_end,
            summary="Balayage & Gloss",
            description="Summer visit",
            location="Atelier Hair Studio",
            dtstamp=datetime(2026, 7, 1, 12, 0, tzinfo=timezone.utc),
        )
        assert "DTSTART:20260715T140000Z" in ics_summer
        assert "DTEND:20260715T153000Z" in ics_summer

    def test_escapes_crlf_and_property_injection_and_sanitizes_filename(self):
        ics = build_ics_event(
            uid="uid-123\r\nSUMMARY:INJECTED",
            start_at=datetime(2026, 4, 10, 14, 0, tzinfo=timezone.utc),
            end_at=datetime(2026, 4, 10, 15, 0, tzinfo=timezone.utc),
            summary="Cut, Color; Gloss\r\nATTENDEE:mailto:evil@example.com",
            description="Line 1\r\nBEGIN:VALARM\r\nTRIGGER:-PT1M\r\nEND:VALARM",
            location="123 Main St, Suite 2; New York\\NY",
            dtstamp=datetime(2026, 4, 1, 9, 0, tzinfo=timezone.utc),
        )
        lines = ics.split("\r\n")
        assert all(not line.startswith("ATTENDEE:") for line in lines)
        assert all(not line.startswith("BEGIN:VALARM") for line in lines)
        assert all(len(line.encode("utf-8")) <= 75 for line in lines if line)

        escaped = escape_ical_text("A, B; C\\D\r\nLine2")
        assert escaped == r"A\, B\; C\\D\nLine2"

        safe_name = sanitize_ics_filename('bad"\r\nX-Injected: yes/../file.ics')
        assert "\r" not in safe_name and "\n" not in safe_name and '"' not in safe_name

    def test_scoped_calendar_ics_requires_proof_or_owner_and_isolates_tenants(self):
        booking_id = uuid.uuid4()
        ctx = _make_ctx(shop_id=2, slug="atelier-studio")

        booking = SimpleNamespace(
            id=booking_id,
            shop_id=2,
            service_id=1,
            secondary_service_id=None,
            stylist_id=1,
            customer_name="Maya Lin",
            customer_email="maya.lin@example.com",
            customer_phone="+15550191001",
            preferred_style_text="Caramel dimension",
            status=BookingStatus.CONFIRMED,
            start_at_utc=datetime(2026, 7, 15, 14, 0, tzinfo=timezone.utc),
            end_at_utc=datetime(2026, 7, 15, 16, 30, tzinfo=timezone.utc),
        )
        service = SimpleNamespace(id=1, name="Balayage & Gloss")
        stylist = SimpleNamespace(id=1, name="Elena Rostova")
        shop = SimpleNamespace(id=2, name="Atelier Hair Studio", address="142 Mercer St, New York, NY")

        # 1. Anonymous request with NO email/phone proof -> 401
        session_unauth = AsyncMock()
        with _scoped_overrides(ctx=ctx, session=session_unauth, user_id=None):
            client = TestClient(app)
            unauth_resp = client.get(f"/s/atelier-studio/bookings/{booking_id}/calendar.ics")
        assert unauth_resp.status_code == 401

        # 2. Matching guest email (case-insensitive) -> 200 text/calendar
        row_result = MagicMock()
        row_result.first.return_value = (booking, service, None, stylist, shop)
        session_guest = AsyncMock()
        session_guest.execute = AsyncMock(return_value=row_result)
        with _scoped_overrides(ctx=ctx, session=session_guest, user_id=None):
            client = TestClient(app)
            ok_resp = client.get(
                f"/s/atelier-studio/bookings/{booking_id}/calendar.ics",
                params={"email": "MAYA.LIN@EXAMPLE.COM"},
            )
        assert ok_resp.status_code == 200
        assert ok_resp.headers["content-type"].startswith("text/calendar")
        assert f"atelier-studio-{booking_id}.ics" in ok_resp.headers["content-disposition"]
        assert "DTSTART:20260715T140000Z" in ok_resp.text
        assert "DTEND:20260715T163000Z" in ok_resp.text
        assert "Balayage & Gloss with Elena Rostova" in ok_resp.text

        # 3. Wrong guest email -> 404 (no existence leak)
        with _scoped_overrides(ctx=ctx, session=session_guest, user_id=None):
            client = TestClient(app)
            wrong_email_resp = client.get(
                f"/s/atelier-studio/bookings/{booking_id}/calendar.ics",
                params={"email": "attacker@example.com"},
            )
        assert wrong_email_resp.status_code == 404

        # 4. Missing or cross-tenant booking (scoped query returns None) -> 404
        empty_result = MagicMock()
        empty_result.first.return_value = None
        session_missing = AsyncMock()
        session_missing.execute = AsyncMock(return_value=empty_result)
        other_shop_ctx = _make_ctx(shop_id=99, slug="other-salon", name="Other Salon")
        with _scoped_overrides(ctx=other_shop_ctx, session=session_missing, user_id=None):
            client = TestClient(app)
            cross_tenant_resp = client.get(
                f"/s/other-salon/bookings/{booking_id}/calendar.ics",
                params={"email": "maya.lin@example.com"},
            )
        assert cross_tenant_resp.status_code == 404

        # 5. Cancelled booking -> 400
        cancelled_booking = SimpleNamespace(**{**booking.__dict__, "status": BookingStatus.CANCELLED})
        cancelled_result = MagicMock()
        cancelled_result.first.return_value = (cancelled_booking, service, None, stylist, shop)
        session_cancelled = AsyncMock()
        session_cancelled.execute = AsyncMock(return_value=cancelled_result)
        with _scoped_overrides(ctx=ctx, session=session_cancelled, user_id=None):
            client = TestClient(app)
            cancelled_resp = client.get(
                f"/s/atelier-studio/bookings/{booking_id}/calendar.ics",
                params={"email": "maya.lin@example.com"},
            )
        assert cancelled_resp.status_code == 400

        # 6. Authenticated shop owner works without guest proof
        owner_member = SimpleNamespace(shop_id=2, user_id="user_owner", role=ShopMemberRole.OWNER)
        with (
            _scoped_overrides(ctx=ctx, session=session_guest, user_id="user_owner"),
            patch("app.routes_scoped.get_shop_member", AsyncMock(return_value=owner_member)),
        ):
            client = TestClient(app)
            owner_resp = client.get(f"/s/atelier-studio/bookings/{booking_id}/calendar.ics")
        assert owner_resp.status_code == 200
        assert "DTSTART:20260715T140000Z" in owner_resp.text
