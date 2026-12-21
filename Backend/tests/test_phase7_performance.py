"""Phase 7 performance & O(1) query-count regression tests (DB-free).

Verifies that availability lookups, owner schedules, customer booking tracking,
and service booking listings execute in constant O(1) queries regardless of N
(stylists/bookings count), enforce shop_id scoping, and handle empty inputs.
"""

from datetime import date, datetime, time, timedelta, timezone
import os
import sys
import uuid

import pytest
from sqlalchemy.dialects import postgresql

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import main as app_main
from app import public_booking, routes_scoped
from app.models import (
    Booking,
    BookingStatus,
    Service,
    ShopMember,
    ShopMemberRole,
    Stylist,
    TimeOffBlock,
)
from app.tenancy.context import ShopContext, ShopResolutionSource


def _compile_pg(stmt) -> str:
    """Compile a SQLAlchemy statement using the PostgreSQL dialect."""
    return str(stmt.compile(dialect=postgresql.dialect()))


def _next_working_date(offset_days: int = 4) -> date:
    """Pick a future weekday within configured working days."""
    candidate = datetime.now(timezone.utc).date() + timedelta(days=offset_days)
    while not app_main.is_working_day(candidate):
        candidate += timedelta(days=1)
    return candidate


class _ScalarSeq:
    def __init__(self, items: list):
        self._items = items

    def all(self) -> list:
        return list(self._items)


class _FakeResult:
    def __init__(self, *, scalar=None, scalars: list | None = None, rows: list | None = None):
        self._scalar = scalar
        self._scalars = scalars if scalars is not None else []
        self._rows = rows if rows is not None else []

    def scalar_one_or_none(self):
        return self._scalar

    def scalars(self) -> _ScalarSeq:
        return _ScalarSeq(self._scalars)

    def all(self) -> list:
        return list(self._rows)


class _CountingAsyncSession:
    """Mock AsyncSession that counts every execute() / get() and captures compiled SQL."""

    def __init__(self, resolver):
        self._resolver = resolver
        self.execute_count = 0
        self.get_count = 0
        self.executed_sql: list[str] = []

    @property
    def total_queries(self) -> int:
        return self.execute_count + self.get_count

    async def execute(self, stmt, *args, **kwargs):
        self.execute_count += 1
        sql = _compile_pg(stmt)
        self.executed_sql.append(sql)
        return self._resolver(sql, stmt)

    async def get(self, *args, **kwargs):
        self.get_count += 1
        return None


def _make_stylists(count: int, shop_id: int = 7) -> list[Stylist]:
    return [
        Stylist(
            id=100 + i,
            shop_id=shop_id,
            name=f"Stylist {i}",
            work_start=time(9, 0),
            work_end=time(17, 0),
            active=True,
        )
        for i in range(count)
    ]


def _make_bookings(
    count: int,
    target_date: date,
    stylist: Stylist,
    *,
    shop_id: int = 7,
    service_id: int = 10,
    secondary_service_id: int | None = 11,
) -> list[Booking]:
    now = datetime.now(timezone.utc)
    base = datetime.combine(target_date, time(9, 0), tzinfo=timezone.utc)
    return [
        Booking(
            id=uuid.uuid4(),
            shop_id=shop_id,
            service_id=service_id,
            secondary_service_id=secondary_service_id,
            stylist_id=stylist.id,
            customer_name=f"Customer {i}",
            customer_email="customer@example.com",
            customer_phone="+15551234567",
            preferred_style_text=None,
            preferred_style_image_url=None,
            discount_cents=500,
            start_at_utc=base + timedelta(minutes=30 * i),
            end_at_utc=base + timedelta(minutes=30 * (i + 1)),
            status=BookingStatus.CONFIRMED,
            created_at=now,
        )
        for i in range(count)
    ]


class TestAvailabilityO1Queries:
    """Prove get_availability & check_availability execute constant queries as N grows."""

    @pytest.mark.asyncio
    async def test_main_get_availability_constant_queries_for_2_vs_20_stylists(self):
        target_date = _next_working_date()
        service = Service(id=10, shop_id=7, name="Haircut", duration_minutes=30, price_cents=3500)
        now = datetime.now(timezone.utc)

        async def _run(n_stylists: int):
            stylists = _make_stylists(n_stylists, shop_id=7)
            day_start = datetime.combine(target_date, time(9, 0), tzinfo=timezone.utc)
            active_booking = (
                Booking(
                    id=uuid.uuid4(),
                    shop_id=7,
                    service_id=10,
                    stylist_id=stylists[0].id,
                    start_at_utc=day_start + timedelta(minutes=60),
                    end_at_utc=day_start + timedelta(minutes=90),
                    status=BookingStatus.CONFIRMED,
                )
                if stylists
                else None
            )
            expired_hold = (
                Booking(
                    id=uuid.uuid4(),
                    shop_id=7,
                    service_id=10,
                    stylist_id=stylists[0].id,
                    start_at_utc=day_start + timedelta(minutes=120),
                    end_at_utc=day_start + timedelta(minutes=150),
                    status=BookingStatus.HOLD,
                    hold_expires_at_utc=now - timedelta(minutes=5),
                )
                if stylists
                else None
            )
            time_off = (
                TimeOffBlock(
                    id=1,
                    stylist_id=stylists[-1].id,
                    start_at_utc=day_start + timedelta(minutes=180),
                    end_at_utc=day_start + timedelta(minutes=210),
                )
                if stylists
                else None
            )

            def _resolver(sql: str, _stmt):
                if "FROM services" in sql:
                    return _FakeResult(scalar=service)
                if "FROM stylists" in sql and "FROM time_off_blocks" not in sql:
                    return _FakeResult(scalars=stylists)
                if "FROM bookings" in sql:
                    items = [b for b in (active_booking, expired_hold) if b is not None]
                    return _FakeResult(scalars=items)
                if "FROM time_off_blocks" in sql:
                    return _FakeResult(scalars=[time_off] if time_off is not None else [])
                return _FakeResult(scalars=[])

            session = _CountingAsyncSession(_resolver)
            slots = await app_main.get_availability(
                service_id=10,
                date=target_date.isoformat(),
                tz_offset_minutes=0,
                session=session,
            )
            return slots, session

        slots_0, sess_0 = await _run(0)
        assert slots_0 == []
        assert sess_0.total_queries == 2
        assert sess_0.get_count == 0

        slots_2, sess_2 = await _run(2)
        slots_20, sess_20 = await _run(20)

        assert sess_2.get_count == 0
        assert sess_20.get_count == 0
        assert sess_2.total_queries == 4
        assert sess_20.total_queries == 4
        assert sess_2.total_queries == sess_20.total_queries

        # Verify blocked time slots were excluded and expired hold slot remained available
        day_start = datetime.combine(target_date, time(9, 0), tzinfo=timezone.utc)
        stylist0_starts = {s["start_time"] for s in slots_2 if s["stylist_id"] == 100}
        assert day_start + timedelta(minutes=60) not in stylist0_starts  # confirmed booking blocked
        assert day_start + timedelta(minutes=120) in stylist0_starts  # expired hold does not block

        # Verify tenant scoping on batched queries
        assert any("bookings.shop_id =" in sql and "bookings.stylist_id IN" in sql for sql in sess_20.executed_sql)
        assert any("stylists.shop_id =" in sql for sql in sess_20.executed_sql)

    @pytest.mark.asyncio
    async def test_public_check_availability_constant_queries_for_2_vs_20_stylists(self):
        target_date = _next_working_date(6)
        service = Service(id=10, shop_id=7, name="Haircut", duration_minutes=30, price_cents=3500)
        ctx = ShopContext(
            shop_id=7,
            shop_slug="demo-shop",
            shop_name="Demo Shop",
            source=ShopResolutionSource.URL_SLUG,
        )
        now = datetime.now(timezone.utc)

        async def _run(n_stylists: int):
            stylists = _make_stylists(n_stylists, shop_id=7)
            day_start = public_booking.to_utc_from_local(target_date, time(9, 0))
            active_booking = (
                Booking(
                    id=uuid.uuid4(),
                    shop_id=7,
                    service_id=10,
                    stylist_id=stylists[0].id,
                    start_at_utc=day_start + timedelta(minutes=30),
                    end_at_utc=day_start + timedelta(minutes=60),
                    status=BookingStatus.CONFIRMED,
                )
                if stylists
                else None
            )
            active_hold = (
                Booking(
                    id=uuid.uuid4(),
                    shop_id=7,
                    service_id=10,
                    stylist_id=stylists[-1].id,
                    start_at_utc=day_start + timedelta(minutes=90),
                    end_at_utc=day_start + timedelta(minutes=120),
                    status=BookingStatus.HOLD,
                    hold_expires_at_utc=now + timedelta(minutes=5),
                )
                if stylists
                else None
            )
            time_off = (
                TimeOffBlock(
                    id=5,
                    stylist_id=stylists[0].id,
                    start_at_utc=day_start + timedelta(minutes=150),
                    end_at_utc=day_start + timedelta(minutes=180),
                )
                if stylists
                else None
            )

            def _resolver(sql: str, _stmt):
                if "FROM services" in sql:
                    return _FakeResult(scalar=service)
                if "FROM stylists" in sql and "FROM time_off_blocks" not in sql:
                    return _FakeResult(scalars=stylists)
                if "FROM bookings" in sql:
                    return _FakeResult(scalars=[b for b in (active_booking, active_hold) if b is not None])
                if "FROM time_off_blocks" in sql:
                    return _FakeResult(scalars=[time_off] if time_off is not None else [])
                return _FakeResult(scalars=[])

            session = _CountingAsyncSession(_resolver)
            res = await public_booking.check_availability(
                service_id=10,
                date=target_date.isoformat(),
                stylist_id=None,
                ctx=ctx,
                session=session,
            )
            return res, session

        res_0, sess_0 = await _run(0)
        assert res_0.slots == []
        assert sess_0.total_queries == 2

        res_2, sess_2 = await _run(2)
        res_20, sess_20 = await _run(20)

        assert sess_2.get_count == 0
        assert sess_20.get_count == 0
        assert sess_2.total_queries == 4
        assert sess_20.total_queries == 4
        assert sess_2.total_queries == sess_20.total_queries
        assert len(res_20.slots) > len(res_2.slots)
        assert any("bookings.shop_id =" in sql and "bookings.stylist_id IN" in sql for sql in sess_20.executed_sql)
        assert any("FROM time_off_blocks JOIN stylists" in sql for sql in sess_20.executed_sql)


class TestBookingLookupsO1Queries:
    """Prove owner schedule, booking track/lookup, and service booking views stay O(1)."""

    @pytest.mark.asyncio
    async def test_legacy_owner_schedule_constant_queries_for_2_vs_20_bookings(self):
        target_date = _next_working_date()
        ctx = ShopContext(shop_id=7, shop_slug="demo", shop_name="Demo", source=ShopResolutionSource.URL_SLUG)
        stylists = _make_stylists(3, shop_id=7)
        primary_service = Service(id=10, shop_id=7, name="Haircut", duration_minutes=30, price_cents=3500)
        secondary_service = Service(id=11, shop_id=7, name="Beard Trim", duration_minutes=15, price_cents=1500)

        async def _run(n_bookings: int):
            bookings = _make_bookings(n_bookings, target_date, stylists[0], secondary_service_id=11)
            joined_rows = [
                (b, primary_service, stylists[0], secondary_service if idx % 2 == 0 else None)
                for idx, b in enumerate(bookings)
            ]

            def _resolver(sql: str, _stmt):
                if "FROM stylists" in sql and "FROM time_off_blocks" not in sql:
                    return _FakeResult(scalars=stylists)
                if "FROM stylist_specialties" in sql:
                    return _FakeResult(scalars=[])
                if "FROM bookings" in sql:
                    return _FakeResult(rows=joined_rows)
                if "FROM time_off_blocks" in sql:
                    return _FakeResult(scalars=[], rows=[])
                return _FakeResult(scalars=[], rows=[])

            session = _CountingAsyncSession(_resolver)
            schedule = await app_main._get_owner_schedule_internal(
                date=target_date.isoformat(),
                tz_offset_minutes=0,
                session=session,
                ctx=ctx,
            )
            return schedule, session

        sched_0, sess_0 = await _run(0)
        sched_2, sess_2 = await _run(2)
        sched_20, sess_20 = await _run(20)

        assert len(sched_0.bookings) == 0
        assert len(sched_2.bookings) == 2
        assert len(sched_20.bookings) == 20
        assert sess_0.total_queries == 5
        assert sess_2.total_queries == 5
        assert sess_20.total_queries == 5
        assert sched_20.bookings[0].secondary_service_name == "Beard Trim"
        assert sched_20.bookings[1].secondary_service_name is None
        assert any("LEFT OUTER JOIN services AS services_1" in sql for sql in sess_20.executed_sql)

    @pytest.mark.asyncio
    async def test_scoped_owner_schedule_constant_queries_for_2_vs_20_bookings(self):
        target_date = _next_working_date()
        ctx = ShopContext(shop_id=7, shop_slug="demo", shop_name="Demo", source=ShopResolutionSource.URL_SLUG)
        owner = ShopMember(shop_id=7, user_id="owner_1", role=ShopMemberRole.OWNER.value)
        stylists = _make_stylists(3, shop_id=7)
        primary_service = Service(id=10, shop_id=7, name="Haircut", duration_minutes=30, price_cents=3500)
        secondary_service = Service(id=11, shop_id=7, name="Beard Trim", duration_minutes=15, price_cents=1500)

        async def _run(n_bookings: int):
            bookings = _make_bookings(n_bookings, target_date, stylists[0], secondary_service_id=11)
            joined_rows = [(b, primary_service, stylists[0], secondary_service) for b in bookings]

            def _resolver(sql: str, _stmt):
                if "FROM shop_members" in sql:
                    return _FakeResult(scalar=owner)
                if "FROM stylists" in sql and "FROM time_off_blocks" not in sql:
                    return _FakeResult(scalars=stylists)
                if "FROM stylist_specialties" in sql:
                    return _FakeResult(scalars=[])
                if "FROM bookings" in sql:
                    return _FakeResult(rows=joined_rows)
                if "FROM time_off_blocks" in sql:
                    return _FakeResult(scalars=[], rows=[])
                return _FakeResult(scalars=[], rows=[])

            session = _CountingAsyncSession(_resolver)
            schedule = await routes_scoped.scoped_owner_schedule(
                date=target_date.isoformat(),
                tz_offset_minutes=0,
                ctx=ctx,
                session=session,
                user_id="owner_1",
            )
            return schedule, session

        sched_0, sess_0 = await _run(0)
        sched_2, sess_2 = await _run(2)
        sched_20, sess_20 = await _run(20)

        assert len(sched_0.bookings) == 0
        assert len(sched_2.bookings) == 2
        assert len(sched_20.bookings) == 20
        assert sess_0.total_queries == 6
        assert sess_2.total_queries == 6
        assert sess_20.total_queries == 6
        assert all(b.secondary_service_name == "Beard Trim" for b in sched_20.bookings)
        assert any("LEFT OUTER JOIN services AS services_1" in sql for sql in sess_20.executed_sql)

    @pytest.mark.asyncio
    @pytest.mark.parametrize("mode", ["track_email", "lookup_phone"])
    async def test_track_and_lookup_bookings_execute_single_query(self, mode: str):
        target_date = _next_working_date()
        stylist = _make_stylists(1, shop_id=7)[0]
        service = Service(id=10, shop_id=7, name="Haircut", duration_minutes=30, price_cents=3500)
        secondary = Service(id=11, shop_id=7, name="Wash", duration_minutes=15, price_cents=1500)

        async def _run(n_bookings: int):
            bookings = _make_bookings(n_bookings, target_date, stylist, secondary_service_id=11)
            rows = [
                (
                    b,
                    service if idx > 0 or n_bookings <= 1 else None,
                    secondary if idx % 2 == 0 else None,
                    stylist if idx > 0 or n_bookings <= 1 else None,
                )
                for idx, b in enumerate(bookings)
            ]
            session = _CountingAsyncSession(lambda sql, _stmt: _FakeResult(rows=rows))
            if mode == "track_email":
                items = await app_main.track_bookings(email="Customer@Example.com", session=session)
            else:
                items = await app_main.lookup_bookings(phone="(555) 123-4567", session=session)
            return items, session

        items_0, sess_0 = await _run(0)
        items_2, sess_2 = await _run(2)
        items_20, sess_20 = await _run(20)

        assert items_0 == []
        assert len(items_2) == 2
        assert len(items_20) == 20
        assert sess_0.total_queries == 1
        assert sess_2.total_queries == 1
        assert sess_20.total_queries == 1
        assert sess_20.get_count == 0

        # Verify joined names, pricing calculation, and graceful Unknown fallbacks
        assert items_20[0].service_name == "Unknown Service"
        assert items_20[0].stylist_name == "Unknown Stylist"
        assert items_20[0].secondary_service_name == "Wash"
        assert items_20[0].total_price_cents == 1000  # 0 + 1500 - 500
        assert items_20[1].service_name == "Haircut"
        assert items_20[1].secondary_service_name is None
        assert items_20[1].total_price_cents == 3000  # 3500 + 0 - 500
        assert items_20[2].total_price_cents == 4500  # 3500 + 1500 - 500

        sql = sess_20.executed_sql[0]
        assert "LEFT OUTER JOIN services" in sql
        assert "LEFT OUTER JOIN stylists" in sql
        assert "services.shop_id = bookings.shop_id" in sql
        assert "stylists.shop_id = bookings.shop_id" in sql

    @pytest.mark.asyncio
    async def test_get_bookings_by_service_executes_single_query(self):
        target_date = _next_working_date()
        stylist = _make_stylists(1, shop_id=7)[0]

        async def _run(n_bookings: int):
            bookings = _make_bookings(n_bookings, target_date, stylist, secondary_service_id=None)
            rows = [(b, stylist if idx > 0 else None) for idx, b in enumerate(bookings)]
            session = _CountingAsyncSession(lambda sql, _stmt: _FakeResult(rows=rows))
            items = await app_main.get_bookings_by_service(service_id=10, session=session)
            return items, session

        items_0, sess_0 = await _run(0)
        items_2, sess_2 = await _run(2)
        items_20, sess_20 = await _run(20)

        assert items_0 == []
        assert len(items_2) == 2
        assert len(items_20) == 20
        assert sess_0.total_queries == 1
        assert sess_2.total_queries == 1
        assert sess_20.total_queries == 1
        assert sess_20.get_count == 0
        assert items_20[0].stylist_name == "Unknown Stylist"
        assert items_20[1].stylist_name == stylist.name
        assert "LEFT OUTER JOIN stylists" in sess_20.executed_sql[0]
