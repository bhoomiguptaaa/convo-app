"""
DB-free unit tests for SDE Batch 2 backend endpoints:
- GET /s/{slug}/owner/audit-log (event normalization, sorting, limit clamping, RBAC, tenant isolation)
- GET /s/{slug}/owner/customer-profile (cross-channel timeline merging, stats, tenant isolation)
"""

from __future__ import annotations

import sys
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

# Allow running from repo root or Backend/
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.auth import get_current_user_id
from app.cab_booking import CabBookingCreateRequest
from app.cab_models import CabBookingChannel
from app.core.db import get_session
from app.main import app
from app.models import (
    BookingStatus,
    CallSummaryStatus,
    ShopMemberRole,
    TimeOffRequestStatus,
)
from app.routes_scoped import get_shop_context_from_slug
from app.tenancy import ShopContext


def _make_ctx(shop_id: int = 2, slug: str = "atelier-studio") -> ShopContext:
    return ShopContext(
        shop_id=shop_id,
        shop_slug=slug,
        shop_name="Atelier Hair Studio",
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

    app.dependency_overrides[get_shop_context_from_slug] = override_ctx
    app.dependency_overrides[get_session] = override_session
    if user_id is not None:
        async def override_user():
            return user_id

        app.dependency_overrides[get_current_user_id] = override_user
    try:
        yield
    finally:
        app.dependency_overrides.clear()


class TestScopedAuditLog:
    def test_requires_clerk_auth_and_owner_rbac(self):
        ctx = _make_ctx()
        session = AsyncMock()
        # Missing Bearer header -> 401
        with _scoped_overrides(ctx=ctx, session=session, user_id=None):
            client = TestClient(app)
            unauth = client.get("/s/atelier-studio/owner/audit-log")
        assert unauth.status_code == 401

        # Non-member -> 403
        with (
            _scoped_overrides(ctx=ctx, session=session, user_id="user_outsider"),
            patch("app.auth.get_shop_member", AsyncMock(return_value=None)),
        ):
            client = TestClient(app)
            forbidden = client.get("/s/atelier-studio/owner/audit-log")
        assert forbidden.status_code == 403

    def test_normalizes_sorts_and_clamps_limits_across_channels(self):
        ctx = _make_ctx(shop_id=2, slug="atelier-studio")
        owner_member = SimpleNamespace(shop_id=2, user_id="user_owner", role=ShopMemberRole.OWNER)

        booking_confirmed_id = uuid.uuid4()
        booking_hold_id = uuid.uuid4()
        booking_cancelled_id = uuid.uuid4()
        call_id = uuid.uuid4()

        booking_rows = [
            (
                SimpleNamespace(
                    id=booking_confirmed_id,
                    status=BookingStatus.CONFIRMED,
                    customer_name="Maya Lin",
                    customer_email="maya.lin@example.com",
                    customer_phone="+15550191001",
                    start_at_utc=datetime(2026, 12, 22, 15, 0, tzinfo=timezone.utc),
                    created_at=datetime(2026, 12, 21, 14, 0, tzinfo=timezone.utc),
                    updated_at=datetime(2026, 12, 21, 14, 5, tzinfo=timezone.utc),
                ),
                SimpleNamespace(id=2, name="Balayage & Gloss"),
                SimpleNamespace(id=1, name="Elena Rostova"),
            ),
            (
                SimpleNamespace(
                    id=booking_hold_id,
                    status=BookingStatus.HOLD,
                    customer_name="Liam Carter",
                    customer_email="liam.carter@example.com",
                    customer_phone="+15550191002",
                    start_at_utc=datetime(2026, 12, 22, 16, 30, tzinfo=timezone.utc),
                    created_at=datetime(2026, 12, 21, 15, 20, tzinfo=timezone.utc),
                    updated_at=datetime(2026, 12, 21, 15, 20, tzinfo=timezone.utc),
                ),
                SimpleNamespace(id=1, name="Signature Haircut"),
                SimpleNamespace(id=2, name="Marcus Vance"),
            ),
            (
                SimpleNamespace(
                    id=booking_cancelled_id,
                    status=BookingStatus.CANCELLED,
                    customer_name="Chloe Bennett",
                    customer_email="chloe.bennett@example.com",
                    customer_phone="+15550191005",
                    start_at_utc=datetime(2026, 12, 22, 17, 0, tzinfo=timezone.utc),
                    created_at=datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc),
                    updated_at=datetime(2026, 12, 21, 15, 45, tzinfo=timezone.utc),
                ),
                SimpleNamespace(id=3, name="Blowout & Style"),
                SimpleNamespace(id=3, name="Sofia Chen"),
            ),
        ]

        call_rows = [
            SimpleNamespace(
                id=call_id,
                call_sid="CA_DEMO_001",
                customer_name="Maya Lin",
                customer_phone="+15550191001",
                service="Balayage & Gloss",
                stylist="Elena Rostova",
                booking_status=CallSummaryStatus.CONFIRMED,
                created_at=datetime(2026, 12, 21, 14, 15, tzinfo=timezone.utc),
            )
        ]

        timeoff_rows = [
            (
                SimpleNamespace(
                    id=12,
                    start_at_utc=datetime(2026, 12, 23, 21, 0, tzinfo=timezone.utc),
                    reason="Color inventory restock",
                    status=TimeOffRequestStatus.APPROVED,
                    created_at=datetime(2026, 12, 21, 13, 30, tzinfo=timezone.utc),
                    reviewed_at_utc=datetime(2026, 12, 21, 16, 0, tzinfo=timezone.utc),
                    reviewer="Studio Owner",
                ),
                SimpleNamespace(id=4, name="Devon Brooks"),
            ),
            (
                SimpleNamespace(
                    id=13,
                    start_at_utc=datetime(2026, 12, 24, 15, 0, tzinfo=timezone.utc),
                    reason="Personal errand",
                    status=TimeOffRequestStatus.REJECTED,
                    created_at=datetime(2026, 12, 21, 11, 0, tzinfo=timezone.utc),
                    reviewed_at_utc=datetime(2026, 12, 21, 13, 45, tzinfo=timezone.utc),
                    reviewer="Studio Owner",
                ),
                SimpleNamespace(id=2, name="Marcus Vance"),
            ),
        ]

        def _make_session():
            bookings_res = MagicMock()
            bookings_res.all.return_value = booking_rows
            calls_res = MagicMock()
            calls_res.scalars.return_value.all.return_value = call_rows
            timeoff_res = MagicMock()
            timeoff_res.all.return_value = timeoff_rows
            sess = AsyncMock()
            sess.execute = AsyncMock(side_effect=[bookings_res, calls_res, timeoff_res])
            return sess

        with (
            _scoped_overrides(ctx=ctx, session=_make_session(), user_id="user_owner"),
            patch("app.auth.get_shop_member", AsyncMock(return_value=owner_member)),
        ):
            client = TestClient(app)
            resp = client.get("/s/atelier-studio/owner/audit-log", params={"limit": 999})

        assert resp.status_code == 200
        body = resp.json()
        assert body["shop_slug"] == "atelier-studio"
        assert body["timezone"] == "America/New_York"
        # 3 bookings + 1 call + 4 timeoff events (2 requests + approved/denied) = 8 events
        assert body["count"] == 8
        events = body["events"]
        actions = [e["action"] for e in events]
        assert actions == [
            "TIME_OFF_APPROVED",
            "BOOKING_CANCELLED",
            "BOOKING_HOLD",
            "VOICE_CALL_LOGGED",
            "BOOKING_CONFIRMED",
            "TIME_OFF_DENIED",
            "TIME_OFF_REQUESTED",
            "TIME_OFF_REQUESTED",
        ]
        assert events[0]["actor_type"] == "owner"
        assert events[3]["actor_type"] == "voice_ivr"
        assert events[6]["actor_type"] == "staff_pin"

        # Verify limit=2 slice & limit=0 clamp to 1
        with (
            _scoped_overrides(ctx=ctx, session=_make_session(), user_id="user_owner"),
            patch("app.auth.get_shop_member", AsyncMock(return_value=owner_member)),
        ):
            client = TestClient(app)
            sliced = client.get("/s/atelier-studio/owner/audit-log", params={"limit": 2}).json()
        assert sliced["count"] == 2
        assert sliced["events"][0]["action"] == "TIME_OFF_APPROVED"

        with (
            _scoped_overrides(ctx=ctx, session=_make_session(), user_id="user_owner"),
            patch("app.auth.get_shop_member", AsyncMock(return_value=owner_member)),
        ):
            client = TestClient(app)
            min_clamped = client.get("/s/atelier-studio/owner/audit-log", params={"limit": 0}).json()
        assert min_clamped["count"] == 1


class TestUnifiedCustomerTimeline:
    def test_merges_bookings_and_voice_calls_sorted_newest_first(self):
        ctx = _make_ctx(shop_id=2, slug="atelier-studio")
        owner_member = SimpleNamespace(shop_id=2, user_id="user_owner", role=ShopMemberRole.OWNER)

        b1_id = uuid.uuid4()
        b2_id = uuid.uuid4()
        c1_id = uuid.uuid4()

        booking_rows = [
            (
                SimpleNamespace(
                    id=b2_id,
                    service_id=2,
                    stylist_id=1,
                    customer_name="Maya Lin",
                    customer_phone="+15550191001",
                    customer_email="maya.lin@example.com",
                    preferred_style_text="Caramel balayage, ammonia-free gloss",
                    discount_cents=0,
                    status=BookingStatus.CONFIRMED,
                    start_at_utc=datetime(2026, 12, 22, 15, 0, tzinfo=timezone.utc),
                    created_at=datetime(2026, 12, 21, 14, 0, tzinfo=timezone.utc),
                ),
                SimpleNamespace(id=2, name="Balayage & Gloss", price_cents=24000),
                SimpleNamespace(id=1, name="Elena Rostova"),
            ),
            (
                SimpleNamespace(
                    id=b1_id,
                    service_id=3,
                    stylist_id=1,
                    customer_name="Maya Lin",
                    customer_phone="+15550191001",
                    customer_email="maya.lin@example.com",
                    preferred_style_text=None,
                    discount_cents=500,
                    status=BookingStatus.CONFIRMED,
                    start_at_utc=datetime(2026, 11, 15, 16, 0, tzinfo=timezone.utc),
                    created_at=datetime(2026, 11, 14, 10, 0, tzinfo=timezone.utc),
                ),
                SimpleNamespace(id=3, name="Blowout & Style", price_cents=6500),
                SimpleNamespace(id=1, name="Elena Rostova"),
            ),
        ]

        call_rows = [
            SimpleNamespace(
                id=c1_id,
                call_sid="CA_DEMO_001",
                customer_name="Maya Lin",
                customer_phone="+15550191001",
                service="Balayage & Gloss",
                stylist="Elena Rostova",
                booking_status=CallSummaryStatus.CONFIRMED,
                key_notes="Requested ammonia-free gloss via voice call.",
                created_at=datetime(2026, 12, 21, 14, 15, tzinfo=timezone.utc),
            )
        ]

        bookings_res = MagicMock()
        bookings_res.all.return_value = booking_rows
        calls_res = MagicMock()
        calls_res.scalars.return_value.all.return_value = call_rows
        session = AsyncMock()
        session.execute = AsyncMock(side_effect=[bookings_res, calls_res])

        with (
            _scoped_overrides(ctx=ctx, session=session, user_id="user_owner"),
            patch("app.auth.get_shop_member", AsyncMock(return_value=owner_member)),
        ):
            client = TestClient(app)
            resp = client.get(
                "/s/atelier-studio/owner/customer-profile",
                params={"email": "MAYA.LIN@EXAMPLE.COM"},
            )

        assert resp.status_code == 200
        body = resp.json()
        assert body["name"] == "Maya Lin"
        assert body["preferred_stylist"] == "Elena Rostova"
        assert body["last_service"] == "Balayage & Gloss"
        assert body["total_bookings"] == 2
        assert body["total_spend_cents"] == 30000
        assert body["average_spend_cents"] == 15000
        assert len(body["bookings"]) == 2
        assert len(body["timeline"]) == 3
        # Sorted newest first: 2026-12-22 booking -> 2026-12-21 voice call -> 2026-11-15 completed booking
        assert [t["channel"] for t in body["timeline"]] == [
            "web_chat",
            "voice_ivr",
            "web_chat",
        ]
        assert body["timeline"][1]["notes"] == "Requested ammonia-free gloss via voice call."

    def test_cross_tenant_or_missing_customer_returns_404_and_allows_voice_only_phone(self):
        other_ctx = _make_ctx(shop_id=99, slug="other-salon")
        owner_member = SimpleNamespace(shop_id=99, user_id="user_owner", role=ShopMemberRole.OWNER)

        # Missing in other tenant -> 404
        empty_bookings = MagicMock()
        empty_bookings.all.return_value = []
        empty_calls = MagicMock()
        empty_calls.scalars.return_value.all.return_value = []
        sess_missing = AsyncMock()
        sess_missing.execute = AsyncMock(side_effect=[empty_bookings, empty_calls])

        with (
            _scoped_overrides(ctx=other_ctx, session=sess_missing, user_id="user_owner"),
            patch("app.auth.get_shop_member", AsyncMock(return_value=owner_member)),
        ):
            client = TestClient(app)
            missing_resp = client.get(
                "/s/other-salon/owner/customer-profile",
                params={"phone": "+15550191001"},
            )
        assert missing_resp.status_code == 404

        # Voice-only caller lookup (0 web bookings, 1 voice call) -> 200
        voice_only_call = SimpleNamespace(
            id=uuid.uuid4(),
            call_sid="CA_VOICE_999",
            customer_name="Jordan Patel",
            customer_phone="+15550191008",
            service="Keratin Smoothing",
            stylist="Sofia Chen",
            booking_status=CallSummaryStatus.FOLLOW_UP,
            key_notes="Asked about Friday afternoon openings.",
            created_at=datetime(2026, 12, 21, 18, 0, tzinfo=timezone.utc),
        )
        no_bookings = MagicMock()
        no_bookings.all.return_value = []
        one_call = MagicMock()
        one_call.scalars.return_value.all.return_value = [voice_only_call]
        sess_voice = AsyncMock()
        sess_voice.execute = AsyncMock(side_effect=[no_bookings, one_call])

        with (
            _scoped_overrides(ctx=_make_ctx(), session=sess_voice, user_id="user_owner"),
            patch(
                "app.auth.get_shop_member",
                AsyncMock(return_value=SimpleNamespace(shop_id=2, user_id="user_owner", role=ShopMemberRole.OWNER)),
            ),
        ):
            client = TestClient(app)
            voice_resp = client.get(
                "/s/atelier-studio/owner/customer-profile",
                params={"phone": "+15550191008"},
            )
        assert voice_resp.status_code == 200
        v_body = voice_resp.json()
        assert v_body["name"] == "Jordan Patel"
        assert v_body["total_bookings"] == 0
        assert len(v_body["timeline"]) == 1
        assert v_body["timeline"][0]["channel"] == "voice_ivr"


class TestCabBookingChannelValidation:
    def test_cab_booking_request_normalizes_channel_and_rejects_invalid(self):
        base = {
            "pickup_text": "Downtown Tempe, AZ",
            "drop_text": "Phoenix Sky Harbor Airport",
            "pickup_time": "2026-12-22T17:00:00Z",
        }
        req_lower = CabBookingCreateRequest(**base, channel="web")
        assert req_lower.channel == CabBookingChannel.WEB

        req_upper = CabBookingCreateRequest(**base, channel="WEB")
        assert req_upper.channel == CabBookingChannel.WEB

        req_padded = CabBookingCreateRequest(**base, channel=" WhatsApp ")
        assert req_padded.channel == CabBookingChannel.WHATSAPP

        try:
            CabBookingCreateRequest(**base, channel="carrier_pigeon")
        except ValidationError as exc:
            assert "channel" in str(exc)
        else:  # pragma: no cover
            raise AssertionError("Expected ValidationError for invalid channel")
