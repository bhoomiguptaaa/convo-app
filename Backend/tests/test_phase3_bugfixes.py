"""DB-free unit tests verifying Phase 3 backend crash and scoping fixes."""

from datetime import datetime, timezone
from decimal import Decimal
import os
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
import uuid

from fastapi import HTTPException
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _scalar_result(value):
    result = MagicMock()
    result.scalar_one_or_none.return_value = value
    result.scalar.return_value = value
    return result


def _scalars_result(items):
    result = MagicMock()
    scalars = MagicMock()
    scalars.all.return_value = items
    result.scalars.return_value = scalars
    return result


# ────────────────────────────────────────────────────────────────
# 1. require_cab_owner_access: CabOwner import + active field
# ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_require_cab_owner_access_allows_active_and_rejects_inactive():
    from app.auth import require_cab_owner_access
    from app.cab_models import CabOwner
    from app.tenancy import ShopContext

    ctx = ShopContext(shop_id=5, shop_slug="cab-demo", shop_name="Cab Demo", timezone="America/Phoenix")
    session = AsyncMock()

    inactive_owner = CabOwner(shop_id=5, business_name="Cab Demo", active=False)
    session.execute = AsyncMock(return_value=_scalar_result(inactive_owner))

    with patch("app.auth.require_owner_or_manager", new_callable=AsyncMock):
        with pytest.raises(HTTPException) as exc_info:
            await require_cab_owner_access(ctx, "user_123", session)
        assert exc_info.value.status_code == 403

        active_owner = CabOwner(shop_id=5, business_name="Cab Demo", active=True)
        session.execute = AsyncMock(return_value=_scalar_result(active_owner))
        result = await require_cab_owner_access(ctx, "user_123", session)
        assert result is active_owner


# ────────────────────────────────────────────────────────────────
# 2. BookingStatus.CANCELLED + scoped_cancel_booking
# ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_scoped_cancel_booking_sets_cancelled_status():
    from app.models import BookingStatus
    from app.routes_scoped import CancelBookingRequest, scoped_cancel_booking
    from app.tenancy import ShopContext

    assert BookingStatus.CANCELLED.value == "CANCELLED"

    booking_id = uuid.uuid4()
    booking = SimpleNamespace(id=booking_id, shop_id=2, status=BookingStatus.CONFIRMED)
    ctx = ShopContext(shop_id=2, shop_slug="demo-salon", shop_name="Demo Salon", timezone="America/Phoenix")
    session = AsyncMock()
    session.execute = AsyncMock(return_value=_scalar_result(booking))
    session.commit = AsyncMock()

    with patch("app.routes_scoped.require_owner_or_manager", new_callable=AsyncMock):
        response = await scoped_cancel_booking(
            request=CancelBookingRequest(booking_id=str(booking_id)),
            ctx=ctx,
            session=session,
            user_id="user_owner",
        )

    assert booking.status == BookingStatus.CANCELLED
    assert response == {"status": "cancelled", "booking_id": str(booking_id)}
    session.commit.assert_awaited_once()


# ────────────────────────────────────────────────────────────────
# 3. ctx.timezone + Customer resolution without Booking.customer_id
# ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_employee_schedule_uses_ctx_timezone_and_resolves_customer_by_contact():
    from app.models import AppointmentStatus, BookingStatus
    from app.routes_scoped import get_employee_schedule
    from app.tenancy import ShopContext

    ctx = ShopContext(shop_id=3, shop_slug="demo-salon", shop_name="Demo Salon", timezone="America/Phoenix")
    assert not hasattr(ctx, "shop_timezone")

    stylist = SimpleNamespace(id=9, shop_id=3, name="Jordan")
    service = SimpleNamespace(id=12, shop_id=3, name="Haircut")
    # Deliberately omit customer_id to verify no attribute access occurs
    booking = SimpleNamespace(
        id=uuid.uuid4(),
        shop_id=3,
        stylist_id=9,
        service_id=12,
        secondary_service_id=None,
        customer_name="Jane Doe",
        customer_phone="+15551234567",
        customer_email="jane@example.com",
        start_at_utc=datetime(2026, 5, 1, 17, 0, tzinfo=timezone.utc),
        end_at_utc=datetime(2026, 5, 1, 17, 30, tzinfo=timezone.utc),
        status=BookingStatus.CONFIRMED,
        appointment_status=AppointmentStatus.SCHEDULED,
        acknowledged_at_utc=None,
        internal_notes=None,
    )
    customer = SimpleNamespace(id=44, email="jane@example.com", phone="+15551234567")
    stylist_pref = SimpleNamespace(customer_id=44, stylist_id=9, shop_id=3, booking_count=4)
    svc_pref = SimpleNamespace(
        customer_id=44,
        service_id=12,
        shop_id=3,
        preferred_style_text="Mid fade",
        preferred_style_image_url="https://example.com/style.png",
    )
    stats = SimpleNamespace(customer_id=44, total_bookings=6)

    session = AsyncMock()
    session.execute = AsyncMock(
        side_effect=[
            _scalar_result(stylist),
            _scalars_result([booking]),
            _scalars_result([service]),
            _scalars_result([customer]),
            _scalars_result([stylist_pref]),
            _scalars_result([svc_pref]),
            _scalars_result([stats]),
        ]
    )

    with patch("app.routes_scoped.get_authenticated_stylist", new_callable=AsyncMock, return_value=9):
        res = await get_employee_schedule(
            date_str="2026-05-01",
            ctx=ctx,
            authorization="Bearer emp-token",
            session=session,
        )

    assert len(res.bookings) == 1
    assert res.bookings[0].customer_preferences == {
        "preferred_stylist": True,
        "total_visits": 4,
        "total_bookings": 6,
        "preferred_style_text": "Mid fade",
        "preferred_style_image_url": "https://example.com/style.png",
    }


@pytest.mark.asyncio
async def test_customer_preferences_for_booking_handles_missing_and_matched_customer():
    from app.routes_scoped import get_customer_preferences_for_booking
    from app.tenancy import ShopContext

    ctx = ShopContext(shop_id=3, shop_slug="demo-salon", shop_name="Demo Salon", timezone="America/Phoenix")
    booking_id = uuid.uuid4()
    # Deliberately omit customer_id on the mock booking
    booking = SimpleNamespace(
        id=booking_id,
        shop_id=3,
        stylist_id=9,
        service_id=12,
        customer_name="Guest User",
        customer_email="guest@example.com",
        customer_phone="+15559990000",
        preferred_style_text="Short trim",
        preferred_style_image_url=None,
    )

    session = AsyncMock()
    session.execute = AsyncMock(
        side_effect=[
            _scalar_result(booking),
            _scalars_result([]),  # No matching Customer row
        ]
    )
    with patch("app.routes_scoped.get_authenticated_stylist", new_callable=AsyncMock, return_value=9):
        unmatched = await get_customer_preferences_for_booking(
            booking_id=str(booking_id),
            ctx=ctx,
            authorization="Bearer emp-token",
            session=session,
        )
    assert unmatched == {
        "customer_name": "Guest User",
        "has_preferences": False,
        "preferences": None,
    }

    customer = SimpleNamespace(id=77, name="Guest User", email="guest@example.com", phone="+15559990000")
    session.execute = AsyncMock(
        side_effect=[
            _scalar_result(booking),
            _scalars_result([customer]),
            _scalar_result(SimpleNamespace(booking_count=2)),
            _scalar_result(SimpleNamespace(preferred_style_text="Textured crop", preferred_style_image_url=None)),
            _scalar_result(5),
        ]
    )
    with patch("app.routes_scoped.get_authenticated_stylist", new_callable=AsyncMock, return_value=9):
        matched = await get_customer_preferences_for_booking(
            booking_id=str(booking_id),
            ctx=ctx,
            authorization="Bearer emp-token",
            session=session,
        )
    assert matched["has_preferences"] is True
    assert matched["preferences"]["visits_with_stylist"] == 2
    assert matched["preferences"]["total_visits_to_shop"] == 5
    assert matched["preferences"]["preferred_style_text"] == "Textured crop"


# ────────────────────────────────────────────────────────────────
# 4. CabBooking mapped cancelled_at and cancelled_by columns
# ────────────────────────────────────────────────────────────────


def test_cab_booking_has_mapped_cancelled_columns():
    from sqlalchemy import DateTime

    from app.cab_models import CabBooking

    columns = CabBooking.__table__.columns
    assert "cancelled_at" in columns
    assert "cancelled_by" in columns
    assert isinstance(columns["cancelled_at"].type, DateTime)
    assert columns["cancelled_at"].type.timezone is True
    assert columns["cancelled_by"].type.length == 120


# ────────────────────────────────────────────────────────────────
# 5. chat.py & customer_memory.py shop_id scoping
# ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_chat_repeat_intent_passes_shop_id_to_service_lookup(monkeypatch):
    from app import chat
    from app.chat import ChatMessage, chat_with_ai

    monkeypatch.setattr(chat.settings, "openai_api_key", "test-openai-key")
    session = AsyncMock()
    mock_service = SimpleNamespace(id=15, name="Women's Haircut")

    with (
        patch("app.chat.get_customer_context", new_callable=AsyncMock) as mock_get_cust,
        patch("app.chat.find_service_by_name", new_callable=AsyncMock, return_value=mock_service) as mock_find_svc,
    ):
        mock_get_cust.return_value = {"name": "Alex", "last_service": "Women's Haircut"}
        res = await chat_with_ai(
            messages=[ChatMessage(role="user", content="Book me same as last time")],
            session=session,
            context={"stage": "SELECT_SERVICE", "customer_email": "alex@example.com", "customer_name": "Alex"},
            shop_id=7,
        )

    mock_get_cust.assert_awaited_once_with(session, "alex@example.com", shop_id=7)
    mock_find_svc.assert_awaited_once_with(session, 7, "Women's Haircut")
    assert res.action == {
        "type": "select_service",
        "params": {"service_id": 15, "service_name": "Women's Haircut"},
    }


@pytest.mark.asyncio
async def test_get_stylists_context_scopes_specialties_to_shop_stylists():
    from app.chat import get_stylists_context

    stylists = [SimpleNamespace(id=10, name="Sam"), SimpleNamespace(id=11, name="Riley")]
    specialties = [SimpleNamespace(stylist_id=10, tag="fades")]

    session = AsyncMock()
    session.execute = AsyncMock(
        side_effect=[
            _scalars_result(stylists),
            _scalars_result(specialties),
        ]
    )

    text = await get_stylists_context(session, shop_id=4)
    assert "ID 10: Sam (specialties: fades)" in text
    assert "ID 11: Riley (specialties: none)" in text

    specialty_stmt = session.execute.await_args_list[1].args[0]
    compiled_sql = str(specialty_stmt)
    assert "stylist_specialties.stylist_id IN" in compiled_sql


@pytest.mark.asyncio
async def test_customer_memory_scopes_booking_lookup_by_shop_id():
    from app.customer_memory import get_customer_context

    customer = SimpleNamespace(
        id=9,
        email="pat@example.com",
        phone="+15550001111",
        name="Pat",
        preferred_stylist_id=None,
        average_spend_cents=3500,
    )
    booking_result = MagicMock()
    booking_result.first.return_value = None

    session = AsyncMock()
    session.execute = AsyncMock(
        side_effect=[
            _scalar_result(customer),
            _scalar_result(None),
            booking_result,
        ]
    )

    await get_customer_context(session, email="pat@example.com", shop_id=11)
    booking_stmt = session.execute.await_args_list[2].args[0]
    assert "bookings.shop_id =" in str(booking_stmt)


# ────────────────────────────────────────────────────────────────
# 6. notify_owner_new_booking recipient resolution & skip behavior
# ────────────────────────────────────────────────────────────────


def _make_sample_cab_booking(shop_id: int = 1):
    from app.cab_models import CabBookingChannel, CabBookingStatus, CabVehicleType

    return SimpleNamespace(
        id=uuid.uuid4(),
        shop_id=shop_id,
        channel=CabBookingChannel.WEB,
        pickup_text="100 Main St",
        drop_text="PHX Airport",
        pickup_time=datetime(2026, 6, 1, 14, 0, tzinfo=timezone.utc),
        vehicle_type=CabVehicleType.SEDAN_4,
        flight_number=None,
        passengers=2,
        customer_name="Sam",
        customer_email="sam@example.com",
        customer_phone="+15551112222",
        distance_miles=Decimal("12.0"),
        duration_minutes=20,
        final_price=Decimal("48.00"),
        status=CabBookingStatus.PENDING,
    )


@pytest.mark.asyncio
async def test_notify_owner_new_booking_uses_owner_email_and_skips_when_missing(monkeypatch):
    from app import cab_notifications
    from app.cab_notifications import notify_owner_new_booking

    monkeypatch.setattr(cab_notifications.settings, "resend_api_key", "test-resend-api-key")
    monkeypatch.setattr(cab_notifications.settings, "resend_from", "noreply@example.com")

    shop = SimpleNamespace(id=1, name="Metro Cab", slug="metro-cab")
    booking = _make_sample_cab_booking(shop_id=1)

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

    # Case 1: Resolved from CabOwner.email when owner_email is not passed explicitly
    session = AsyncMock()
    session.execute = AsyncMock(
        side_effect=[
            _scalar_result(shop),
            _scalar_result("cab-owner@example.com"),
        ]
    )
    with patch("httpx.AsyncClient", DummyClient):
        sent = await notify_owner_new_booking(session, booking)

    assert sent is True
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["from"] == "noreply@example.com"
    assert sent_payloads[0]["to"] == "cab-owner@example.com"

    # Case 2: Explicit owner_email overrides lookup and never falls back to resend_from
    sent_payloads.clear()
    session.execute = AsyncMock(return_value=_scalar_result(shop))
    with patch("httpx.AsyncClient", DummyClient):
        sent_explicit = await notify_owner_new_booking(
            session, booking, owner_email="explicit-owner@example.com"
        )
    assert sent_explicit is True
    assert sent_payloads[0]["to"] == "explicit-owner@example.com"

    # Case 3: Skips safely when both owner_email and CabOwner.email are None
    sent_payloads.clear()
    session.execute = AsyncMock(
        side_effect=[
            _scalar_result(shop),
            _scalar_result(None),
        ]
    )
    with patch("httpx.AsyncClient", DummyClient):
        skipped = await notify_owner_new_booking(session, booking, owner_email=None)

    assert skipped is False
    assert sent_payloads == []
