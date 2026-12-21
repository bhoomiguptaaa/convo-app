"""Phase 7 concurrency & double-booking prevention tests.

Contains:
- TestDoubleBookingUnit: DB-free unit tests verifying SQL FOR UPDATE locking,
  23P01 exclusion-violation detection, 409 rollback handling, and migration 017 SQL.
- TestDoubleBookingConcurrentPostgres: Real asyncio.gather concurrency tests
  against PostgreSQL/pgvector validating serialization, GiST exclusion constraint,
  back-to-back slots, and CANCELLED/EXPIRED slot rebooking.
"""

import asyncio
from datetime import date, datetime, time, timedelta, timezone
import os
from pathlib import Path
import sys
import uuid

from fastapi import HTTPException
import pytest
from sqlalchemy import text
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.booking_locking import (
    BOOKING_OVERLAP_CONSTRAINT_NAME,
    commit_booking_or_raise_conflict,
    is_booking_overlap_integrity_error,
    lock_stylist_for_booking,
    raise_for_slot_conflict,
)
from app.models import Booking, BookingStatus, Service, Shop, Stylist
from app.tenancy.context import ShopContext, ShopResolutionSource


def _compile_pg(stmt) -> str:
    """Compile a SQLAlchemy statement with PostgreSQL dialect for inspection."""
    return str(stmt.compile(dialect=postgresql.dialect()))


def _next_working_date(start_offset_days: int = 3) -> date:
    """Pick a future weekday within configured shop working days."""
    from app.main import is_working_day

    candidate = datetime.now(timezone.utc).date() + timedelta(days=start_offset_days)
    while not is_working_day(candidate):
        candidate += timedelta(days=1)
    return candidate


class _FakeScalarSequence:
    def __init__(self, items: list):
        self._items = items

    def all(self) -> list:
        return list(self._items)


class _FakeResult:
    def __init__(self, *, scalar=None, scalars: list | None = None, one_pair=None):
        self._scalar = scalar
        self._scalars = scalars if scalars is not None else []
        self._one_pair = one_pair

    def scalar_one_or_none(self):
        return self._scalar

    def scalar_one(self):
        return 0 if self._scalar is None else self._scalar

    def scalars(self) -> _FakeScalarSequence:
        return _FakeScalarSequence(self._scalars)

    def one(self):
        if self._one_pair is None:
            raise AssertionError("Expected .one() pair to be configured")
        return self._one_pair


class _FakeDiag:
    def __init__(self, constraint_name: str | None = None):
        self.constraint_name = constraint_name


class _FakePgError(Exception):
    def __init__(
        self,
        message: str = "",
        *,
        sqlstate: str | None = None,
        pgcode: str | None = None,
        constraint_name: str | None = None,
        diag: _FakeDiag | None = None,
        cause: BaseException | None = None,
    ):
        super().__init__(message)
        self.sqlstate = sqlstate
        self.pgcode = pgcode
        self.constraint_name = constraint_name
        self.diag = diag
        if cause is not None:
            self.__cause__ = cause


def _make_23p01_integrity_error(constraint_name: str = BOOKING_OVERLAP_CONSTRAINT_NAME) -> IntegrityError:
    pg_err = _FakePgError(
        f'conflicting key value violates exclusion constraint "{constraint_name}"',
        sqlstate="23P01",
        constraint_name=constraint_name,
    )
    return IntegrityError("INSERT/UPDATE INTO bookings", {}, pg_err)


class _ScriptedAsyncSession:
    """Minimal AsyncSession double that records executed SQL and handles commit/rollback."""

    def __init__(
        self,
        resolver,
        *,
        commit_exc: Exception | None = None,
    ):
        self._resolver = resolver
        self._commit_exc = commit_exc
        self.executed: list = []
        self.added: list = []
        self.flush_calls = 0
        self.commit_calls = 0
        self.rollback_calls = 0
        self.refresh_calls = 0

    async def execute(self, stmt, *args, **kwargs):
        self.executed.append(stmt)
        return self._resolver(stmt, len(self.executed))

    def add(self, obj) -> None:
        self.added.append(obj)

    async def flush(self) -> None:
        self.flush_calls += 1

    async def commit(self) -> None:
        self.commit_calls += 1
        if self._commit_exc is not None:
            raise self._commit_exc

    async def rollback(self) -> None:
        self.rollback_calls += 1

    async def refresh(self, obj) -> None:
        self.refresh_calls += 1
        if getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()


class TestDoubleBookingUnit:
    """DB-free unit tests for locking, overlap detection, 409 handling, and migration 017."""

    @pytest.mark.asyncio
    async def test_lock_stylist_for_booking_emits_for_update_with_shop_scope(self):
        session = _ScriptedAsyncSession(lambda stmt, _: _FakeResult(scalar=42))
        locked_id = await lock_stylist_for_booking(session, shop_id=7, stylist_id=42)

        assert locked_id == 42
        assert len(session.executed) == 1
        compiled = _compile_pg(session.executed[0])
        compiled_upper = compiled.upper()
        assert "FOR UPDATE" in compiled_upper
        assert "stylists.id" in compiled
        assert "stylists.shop_id" in compiled
        params = dict(session.executed[0].compile(dialect=postgresql.dialect()).params)
        assert set(params.values()) == {7, 42}

    def test_is_booking_overlap_integrity_error_detection(self):
        assert is_booking_overlap_integrity_error(_make_23p01_integrity_error()) is True

        # Asyncpg / psycopg2 nested cause variants
        nested = IntegrityError(
            "stmt",
            {},
            _FakePgError("wrapper", cause=_FakePgError("inner", pgcode="23P01")),
        )
        assert is_booking_overlap_integrity_error(nested) is True

        diag_only = IntegrityError(
            "stmt",
            {},
            _FakePgError("diag match", diag=_FakeDiag(BOOKING_OVERLAP_CONSTRAINT_NAME)),
        )
        assert is_booking_overlap_integrity_error(diag_only) is True

        text_only = IntegrityError(
            "stmt",
            {},
            _FakePgError("ERROR: conflicting key value violates exclusion constraint"),
        )
        assert is_booking_overlap_integrity_error(text_only) is True

        # Unrelated unique constraint violation (23505) or plain ValueError must return False
        unique_violation = IntegrityError(
            "INSERT INTO customers",
            {},
            _FakePgError(
                'duplicate key value violates unique constraint "ix_customers_email"',
                sqlstate="23505",
                constraint_name="ix_customers_email",
            ),
        )
        assert is_booking_overlap_integrity_error(unique_violation) is False
        assert is_booking_overlap_integrity_error(ValueError("not an integrity error")) is False

    @pytest.mark.asyncio
    async def test_raise_for_slot_conflict_expires_stale_hold_and_rejects_active(self):
        now = datetime(2026, 5, 6, 17, 0, tzinfo=timezone.utc)
        stale_hold = Booking(
            id=uuid.uuid4(),
            shop_id=7,
            service_id=10,
            stylist_id=20,
            start_at_utc=now,
            end_at_utc=now + timedelta(minutes=30),
            status=BookingStatus.HOLD,
            hold_expires_at_utc=now - timedelta(minutes=1),
        )

        session = _ScriptedAsyncSession(lambda stmt, _: _FakeResult(scalars=[stale_hold]))
        await raise_for_slot_conflict(
            session,
            shop_id=7,
            stylist_id=20,
            start_at_utc=now,
            end_at_utc=now + timedelta(minutes=30),
            now_utc=now,
        )
        assert stale_hold.status == BookingStatus.EXPIRED
        assert session.flush_calls == 1

        active_hold = Booking(
            id=uuid.uuid4(),
            shop_id=7,
            service_id=10,
            stylist_id=20,
            start_at_utc=now,
            end_at_utc=now + timedelta(minutes=30),
            status=BookingStatus.HOLD,
            hold_expires_at_utc=now + timedelta(minutes=5),
        )
        held_session = _ScriptedAsyncSession(lambda stmt, _: _FakeResult(scalars=[active_hold]))
        with pytest.raises(HTTPException) as exc_info:
            await raise_for_slot_conflict(
                held_session,
                shop_id=7,
                stylist_id=20,
                start_at_utc=now,
                end_at_utc=now + timedelta(minutes=30),
                now_utc=now,
            )
        assert exc_info.value.status_code == 409

    @pytest.mark.asyncio
    async def test_commit_booking_or_raise_conflict_rolls_back_on_23p01(self):
        cleaned = {"called": False}
        session = _ScriptedAsyncSession(
            lambda stmt, _: _FakeResult(),
            commit_exc=_make_23p01_integrity_error(),
        )
        with pytest.raises(HTTPException) as exc_info:
            await commit_booking_or_raise_conflict(
                session,
                conflict_detail="Slot taken",
                on_conflict=lambda: cleaned.__setitem__("called", True),
            )
        assert exc_info.value.status_code == 409
        assert exc_info.value.detail == "Slot taken"
        assert session.rollback_calls == 1
        assert cleaned["called"] is True

        # Non-overlap 23505 IntegrityError must still propagate after rollback
        other_exc = IntegrityError(
            "INSERT",
            {},
            _FakePgError("unique", sqlstate="23505", constraint_name="ix_other"),
        )
        session_other = _ScriptedAsyncSession(lambda stmt, _: _FakeResult(), commit_exc=other_exc)
        with pytest.raises(IntegrityError):
            await commit_booking_or_raise_conflict(session_other)
        assert session_other.rollback_calls == 1

    @pytest.mark.asyncio
    async def test_create_hold_locks_stylist_and_maps_23p01_to_409(self):
        from app.main import HoldRequest, create_hold

        service = Service(id=10, shop_id=7, name="Haircut", duration_minutes=30, price_cents=3500)
        stylist = Stylist(
            id=20,
            shop_id=7,
            name="Alex",
            work_start=time(9, 0),
            work_end=time(17, 0),
            active=True,
        )
        target_date = _next_working_date()

        def _resolver(stmt, _idx):
            sql = _compile_pg(stmt)
            if "FROM services" in sql:
                return _FakeResult(scalar=service)
            if "FROM stylists" in sql and "FOR UPDATE" in sql.upper():
                return _FakeResult(scalar=stylist.id)
            if "FROM stylists" in sql:
                return _FakeResult(scalar=stylist)
            return _FakeResult(scalar=0, scalars=[])

        session = _ScriptedAsyncSession(_resolver, commit_exc=_make_23p01_integrity_error())
        ctx = ShopContext(shop_id=7, shop_slug="demo", shop_name="Demo", source=ShopResolutionSource.URL_SLUG)
        payload = HoldRequest(
            service_id=10,
            stylist_id=20,
            date=target_date.isoformat(),
            start_time="10:00",
            tz_offset_minutes=0,
            customer_name="Jane Doe",
            customer_email="jane@example.com",
        )

        with pytest.raises(HTTPException) as exc_info:
            await create_hold(payload=payload, session=session, ctx=ctx)

        assert exc_info.value.status_code == 409
        assert session.rollback_calls == 1
        assert any("FOR UPDATE" in _compile_pg(s).upper() and "stylists.id" in _compile_pg(s) for s in session.executed)

    @pytest.mark.asyncio
    async def test_confirm_booking_locks_stylist_and_maps_23p01_to_409(self):
        from app.main import ConfirmRequest, confirm_booking

        now = datetime.now(timezone.utc)
        booking_id = uuid.uuid4()
        booking = Booking(
            id=booking_id,
            shop_id=7,
            service_id=10,
            stylist_id=20,
            customer_name="Jane Doe",
            customer_email=None,
            customer_phone=None,
            discount_cents=0,
            start_at_utc=now + timedelta(days=1),
            end_at_utc=now + timedelta(days=1, minutes=30),
            status=BookingStatus.HOLD,
            hold_expires_at_utc=now + timedelta(minutes=5),
        )
        service = Service(id=10, shop_id=7, name="Haircut", duration_minutes=30, price_cents=3500)
        stylist = Stylist(
            id=20,
            shop_id=7,
            name="Alex",
            work_start=time(9, 0),
            work_end=time(17, 0),
            active=True,
        )

        def _resolver(stmt, _idx):
            sql = _compile_pg(stmt)
            if "FROM stylists" in sql and "FOR UPDATE" in sql.upper():
                return _FakeResult(scalar=stylist.id)
            if "FROM bookings" in sql and "bookings.id !=" in sql:
                return _FakeResult(scalars=[])
            if "FROM bookings" in sql:
                return _FakeResult(scalar=booking)
            if "FROM services, stylists" in sql:
                return _FakeResult(one_pair=(service, stylist))
            return _FakeResult(scalars=[])

        session = _ScriptedAsyncSession(_resolver, commit_exc=_make_23p01_integrity_error())

        with pytest.raises(HTTPException) as exc_info:
            await confirm_booking(ConfirmRequest(booking_id=booking_id), session=session)

        assert exc_info.value.status_code == 409
        assert session.rollback_calls == 1
        assert any("FOR UPDATE" in _compile_pg(s).upper() and "stylists.id" in _compile_pg(s) for s in session.executed)

    @pytest.mark.asyncio
    async def test_confirm_booking_quote_locks_stylist_clears_quote_and_maps_23p01_to_409(self):
        from app import public_booking

        now = datetime.now(timezone.utc)
        token = f"quote_test_{uuid.uuid4().hex}"
        public_booking._quote_store[token] = public_booking.QuoteData(
            shop_id=7,
            service_id=10,
            stylist_id=20,
            start_at_utc=now + timedelta(days=1),
            end_at_utc=now + timedelta(days=1, minutes=30),
            customer_name="Jane Doe",
            customer_email=None,
            customer_phone=None,
            service_name="Haircut",
            stylist_name="Alex",
            price_cents=3500,
            duration_minutes=30,
            created_at=now,
        )

        try:
            def _resolver(stmt, _idx):
                sql = _compile_pg(stmt)
                if "FROM stylists" in sql and "FOR UPDATE" in sql.upper():
                    return _FakeResult(scalar=20)
                return _FakeResult(scalars=[])

            session = _ScriptedAsyncSession(_resolver, commit_exc=_make_23p01_integrity_error())

            with pytest.raises(HTTPException) as exc_info:
                await public_booking.confirm_booking_quote(
                    public_booking.ConfirmRequest(quote_token=token),
                    _=True,
                    session=session,
                )

            assert exc_info.value.status_code == 409
            assert session.rollback_calls == 1
            assert token not in public_booking._quote_store
            assert any(
                "FOR UPDATE" in _compile_pg(s).upper() and "stylists.id" in _compile_pg(s)
                for s in session.executed
            )
        finally:
            public_booking._quote_store.pop(token, None)
            public_booking._confirmed_quotes.pop(token, None)

    @pytest.mark.asyncio
    async def test_scoped_reschedule_locks_stylist_checks_overlap_and_maps_23p01(self, monkeypatch):
        from app import routes_scoped

        async def _allow_owner(ctx, user_id, session):
            return None

        monkeypatch.setattr(routes_scoped, "require_owner_or_manager", _allow_owner)

        now = datetime.now(timezone.utc)
        booking_id = uuid.uuid4()
        booking = Booking(
            id=booking_id,
            shop_id=7,
            service_id=10,
            stylist_id=20,
            start_at_utc=now + timedelta(days=1),
            end_at_utc=now + timedelta(days=1, minutes=30),
            status=BookingStatus.CONFIRMED,
        )
        service = Service(id=10, shop_id=7, name="Haircut", duration_minutes=30, price_cents=3500)
        ctx = ShopContext(shop_id=7, shop_slug="demo", shop_name="Demo", source=ShopResolutionSource.URL_SLUG)
        target_date = _next_working_date()
        req = routes_scoped.RescheduleBookingRequest(
            booking_id=str(booking_id),
            new_date=target_date.isoformat(),
            new_time="11:00",
            tz_offset_minutes=0,
        )

        # Case A: active booking conflict caught under lock -> 409 before commit
        conflicting = Booking(
            id=uuid.uuid4(),
            shop_id=7,
            service_id=10,
            stylist_id=20,
            start_at_utc=datetime.combine(target_date, time(11, 0), tzinfo=timezone.utc),
            end_at_utc=datetime.combine(target_date, time(11, 30), tzinfo=timezone.utc),
            status=BookingStatus.CONFIRMED,
        )

        def _conflict_resolver(stmt, _idx):
            sql = _compile_pg(stmt)
            if "FROM stylists" in sql and "FOR UPDATE" in sql.upper():
                return _FakeResult(scalar=20)
            if "FROM services" in sql:
                return _FakeResult(scalar=service)
            if "bookings.id !=" in sql:
                return _FakeResult(scalars=[conflicting])
            return _FakeResult(scalar=booking)

        conflict_session = _ScriptedAsyncSession(_conflict_resolver)
        with pytest.raises(HTTPException) as exc_info:
            await routes_scoped.scoped_reschedule_booking(
                request=req, ctx=ctx, session=conflict_session, user_id="owner_1"
            )
        assert exc_info.value.status_code == 409
        assert conflict_session.commit_calls == 0

        # Case B: DB 23P01 on commit -> rollback + 409
        def _db_race_resolver(stmt, _idx):
            sql = _compile_pg(stmt)
            if "FROM stylists" in sql and "FOR UPDATE" in sql.upper():
                return _FakeResult(scalar=20)
            if "FROM services" in sql:
                return _FakeResult(scalar=service)
            if "bookings.id !=" in sql:
                return _FakeResult(scalars=[])
            return _FakeResult(scalar=booking)

        race_session = _ScriptedAsyncSession(_db_race_resolver, commit_exc=_make_23p01_integrity_error())
        with pytest.raises(HTTPException) as race_exc:
            await routes_scoped.scoped_reschedule_booking(
                request=req, ctx=ctx, session=race_session, user_id="owner_1"
            )
        assert race_exc.value.status_code == 409
        assert race_session.rollback_calls == 1
        assert any(
            "FOR UPDATE" in _compile_pg(s).upper() and "stylists.id" in _compile_pg(s)
            for s in race_session.executed
        )

    @pytest.mark.asyncio
    async def test_legacy_owner_reschedule_locks_stylist_and_maps_23p01_to_409(self):
        from app.main import OwnerRescheduleRequest, _reschedule_owner_booking_internal

        now = datetime.now(timezone.utc)
        booking_id = uuid.uuid4()
        booking = Booking(
            id=booking_id,
            shop_id=7,
            service_id=10,
            stylist_id=20,
            start_at_utc=now + timedelta(days=1),
            end_at_utc=now + timedelta(days=1, minutes=30),
            status=BookingStatus.CONFIRMED,
        )
        service = Service(id=10, shop_id=7, name="Haircut", duration_minutes=30, price_cents=3500)
        stylist = Stylist(
            id=20,
            shop_id=7,
            name="Alex",
            work_start=time(9, 0),
            work_end=time(17, 0),
            active=True,
        )
        ctx = ShopContext(shop_id=7, shop_slug="demo", shop_name="Demo", source=ShopResolutionSource.URL_SLUG)
        target_date = _next_working_date()

        def _resolver(stmt, _idx):
            sql = _compile_pg(stmt)
            if "FROM stylists" in sql and "FOR UPDATE" in sql.upper():
                return _FakeResult(scalar=stylist.id)
            if "FROM stylists" in sql:
                return _FakeResult(scalar=stylist)
            if "FROM services" in sql:
                return _FakeResult(scalar=service)
            if "FROM bookings" in sql and "bookings.id =" in sql:
                return _FakeResult(scalar=booking)
            return _FakeResult(scalars=[])

        session = _ScriptedAsyncSession(_resolver, commit_exc=_make_23p01_integrity_error())
        payload = OwnerRescheduleRequest(
            booking_id=booking_id,
            stylist_id=stylist.id,
            date=target_date.isoformat(),
            start_time="11:00",
            tz_offset_minutes=0,
        )

        with pytest.raises(HTTPException) as exc_info:
            await _reschedule_owner_booking_internal(payload, session, ctx)

        assert exc_info.value.status_code == 409
        assert session.rollback_calls == 1
        assert any("FOR UPDATE" in _compile_pg(s).upper() and "stylists.id" in _compile_pg(s) for s in session.executed)

    def test_migration_017_contains_exclusion_constraint_clauses(self):
        migration_path = (
            Path(__file__).resolve().parents[1] / "migrations" / "017_prevent_double_booking.sql"
        )
        sql = migration_path.read_text(encoding="utf-8")

        assert "CREATE EXTENSION IF NOT EXISTS btree_gist" in sql
        assert "DROP CONSTRAINT IF EXISTS uq_booking_stylist_time_range" in sql
        assert "EXCLUDE USING gist" in sql
        assert "tstzrange(start_at_utc, end_at_utc, '[)')" in sql
        assert "WHERE (status IN ('HOLD', 'CONFIRMED'))" in sql
        assert "no_overlapping_active_bookings" in sql


class TestDoubleBookingConcurrentPostgres:
    """Real concurrent asyncio.gather PostgreSQL integration tests (CI backend-db-integration)."""

    @staticmethod
    async def _seed_fixture(session_factory: async_sessionmaker[AsyncSession], tag: str):
        async with session_factory() as session:
            shop = Shop(
                name=f"Concurrency Shop {tag}",
                slug=f"conc-{tag}",
                timezone="America/Phoenix",
            )
            session.add(shop)
            await session.flush()

            service = Service(
                shop_id=shop.id,
                name=f"Cut {tag}",
                duration_minutes=30,
                price_cents=3000,
            )
            stylist = Stylist(
                shop_id=shop.id,
                name=f"Stylist {tag}",
                work_start=time(9, 0),
                work_end=time(17, 0),
                active=True,
            )
            session.add_all([service, stylist])
            await session.commit()
            await session.refresh(shop)
            await session.refresh(service)
            await session.refresh(stylist)
            return shop, service, stylist

    @staticmethod
    async def _cleanup_fixture(
        session_factory: async_sessionmaker[AsyncSession],
        shop_id: int,
        email_prefix: str,
    ) -> None:
        async with session_factory() as session:
            await session.execute(
                text(
                    "DELETE FROM customer_stylist_preferences "
                    "WHERE shop_id = :shop_id OR stylist_id IN (SELECT id FROM stylists WHERE shop_id = :shop_id)"
                ),
                {"shop_id": shop_id},
            )
            await session.execute(
                text(
                    "DELETE FROM customer_booking_stats "
                    "WHERE customer_id IN (SELECT id FROM customers WHERE email LIKE :prefix)"
                ),
                {"prefix": f"{email_prefix}%"},
            )
            await session.execute(text("DELETE FROM bookings WHERE shop_id = :shop_id"), {"shop_id": shop_id})
            await session.execute(text("DELETE FROM customers WHERE email LIKE :prefix"), {"prefix": f"{email_prefix}%"})
            await session.execute(text("DELETE FROM stylists WHERE shop_id = :shop_id"), {"shop_id": shop_id})
            await session.execute(text("DELETE FROM services WHERE shop_id = :shop_id"), {"shop_id": shop_id})
            await session.execute(text("DELETE FROM shops WHERE id = :shop_id"), {"shop_id": shop_id})
            await session.commit()

    @pytest.mark.asyncio
    async def test_concurrent_exact_slot_holds_allow_only_one(self, async_engine):
        from app.main import HoldRequest, HoldResponse, create_hold

        session_factory = async_sessionmaker(async_engine, class_=AsyncSession, expire_on_commit=False)
        tag = uuid.uuid4().hex[:10]
        email_prefix = f"conc-{tag}-"
        shop, service, stylist = await self._seed_fixture(session_factory, tag)
        target_date = _next_working_date()
        ctx = ShopContext(shop_id=shop.id, shop_slug=shop.slug, shop_name=shop.name)

        try:
            barrier = asyncio.Barrier(5)

            async def _attempt(idx: int):
                payload = HoldRequest(
                    service_id=service.id,
                    stylist_id=stylist.id,
                    date=target_date.isoformat(),
                    start_time="10:00",
                    tz_offset_minutes=0,
                    customer_name=f"Customer {idx}",
                    customer_email=f"{email_prefix}{idx}@example.com",
                )
                async with session_factory() as session:
                    await barrier.wait()
                    return await create_hold(payload=payload, session=session, ctx=ctx)

            results = await asyncio.gather(*(_attempt(i) for i in range(5)), return_exceptions=True)

            successes = [r for r in results if isinstance(r, HoldResponse)]
            conflicts = [r for r in results if isinstance(r, HTTPException) and r.status_code == 409]
            unexpected = [r for r in results if r not in successes and r not in conflicts]

            assert not unexpected, f"Unexpected non-409 failures: {unexpected}"
            assert len(successes) == 1
            assert len(conflicts) == 4

            async with session_factory() as verify_session:
                count_res = await verify_session.execute(
                    text(
                        "SELECT COUNT(*) FROM bookings "
                        "WHERE shop_id = :shop_id AND stylist_id = :stylist_id "
                        "AND status IN ('HOLD', 'CONFIRMED')"
                    ),
                    {"shop_id": shop.id, "stylist_id": stylist.id},
                )
                assert count_res.scalar_one() == 1
        finally:
            await self._cleanup_fixture(session_factory, shop.id, email_prefix)

    @pytest.mark.asyncio
    async def test_concurrent_partial_overlap_holds_allow_only_one(self, async_engine):
        from app.main import HoldRequest, HoldResponse, create_hold

        session_factory = async_sessionmaker(async_engine, class_=AsyncSession, expire_on_commit=False)
        tag = uuid.uuid4().hex[:10]
        email_prefix = f"conc-ov-{tag}-"
        shop, service, stylist = await self._seed_fixture(session_factory, tag)
        target_date = _next_working_date(5)
        ctx = ShopContext(shop_id=shop.id, shop_slug=shop.slug, shop_name=shop.name)
        staggered_times = ["10:00", "10:05", "10:10", "10:15", "10:20"]

        try:
            barrier = asyncio.Barrier(5)

            async def _attempt(idx: int, start_str: str):
                payload = HoldRequest(
                    service_id=service.id,
                    stylist_id=stylist.id,
                    date=target_date.isoformat(),
                    start_time=start_str,
                    tz_offset_minutes=0,
                    customer_name=f"Customer {idx}",
                    customer_email=f"{email_prefix}{idx}@example.com",
                )
                async with session_factory() as session:
                    await barrier.wait()
                    return await create_hold(payload=payload, session=session, ctx=ctx)

            results = await asyncio.gather(
                *(_attempt(i, t) for i, t in enumerate(staggered_times)),
                return_exceptions=True,
            )

            successes = [r for r in results if isinstance(r, HoldResponse)]
            conflicts = [r for r in results if isinstance(r, HTTPException) and r.status_code == 409]
            unexpected = [r for r in results if r not in successes and r not in conflicts]

            assert not unexpected, f"Unexpected non-409 failures: {unexpected}"
            assert len(successes) == 1
            assert len(conflicts) == 4

            async with session_factory() as verify_session:
                count_res = await verify_session.execute(
                    text(
                        "SELECT COUNT(*) FROM bookings "
                        "WHERE shop_id = :shop_id AND stylist_id = :stylist_id "
                        "AND status IN ('HOLD', 'CONFIRMED')"
                    ),
                    {"shop_id": shop.id, "stylist_id": stylist.id},
                )
                assert count_res.scalar_one() == 1
        finally:
            await self._cleanup_fixture(session_factory, shop.id, email_prefix)

    @pytest.mark.asyncio
    async def test_db_exclusion_constraint_blocks_concurrent_raw_inserts(self, async_engine):
        session_factory = async_sessionmaker(async_engine, class_=AsyncSession, expire_on_commit=False)
        tag = uuid.uuid4().hex[:10]
        email_prefix = f"conc-raw-{tag}-"
        shop, service, stylist = await self._seed_fixture(session_factory, tag)
        base_start = datetime.combine(_next_working_date(7), time(11, 0), tzinfo=timezone.utc)

        try:
            barrier = asyncio.Barrier(5)

            async def _raw_insert(idx: int):
                start_at = base_start + timedelta(minutes=idx * 5)
                end_at = start_at + timedelta(minutes=30)
                async with session_factory() as session:
                    booking = Booking(
                        shop_id=shop.id,
                        service_id=service.id,
                        stylist_id=stylist.id,
                        customer_name=f"Raw {idx}",
                        customer_email=f"{email_prefix}{idx}@example.com",
                        start_at_utc=start_at,
                        end_at_utc=end_at,
                        status=BookingStatus.CONFIRMED,
                    )
                    session.add(booking)
                    await barrier.wait()
                    try:
                        await session.commit()
                        return booking.id
                    except IntegrityError as exc:
                        await session.rollback()
                        return exc

            results = await asyncio.gather(*(_raw_insert(i) for i in range(5)))

            created_ids = [r for r in results if isinstance(r, uuid.UUID)]
            overlap_errors = [r for r in results if is_booking_overlap_integrity_error(r)]
            unexpected = [r for r in results if r not in created_ids and r not in overlap_errors]

            assert not unexpected, f"Unexpected results: {unexpected}"
            assert len(created_ids) == 1
            assert len(overlap_errors) == 4

            async with session_factory() as verify_session:
                count_res = await verify_session.execute(
                    text(
                        "SELECT COUNT(*) FROM bookings "
                        "WHERE shop_id = :shop_id AND stylist_id = :stylist_id "
                        "AND status IN ('HOLD', 'CONFIRMED')"
                    ),
                    {"shop_id": shop.id, "stylist_id": stylist.id},
                )
                assert count_res.scalar_one() == 1
        finally:
            await self._cleanup_fixture(session_factory, shop.id, email_prefix)

    @pytest.mark.asyncio
    async def test_concurrent_reschedule_into_same_slot_allows_only_one(self, async_engine):
        from app.main import OwnerRescheduleRequest, _reschedule_owner_booking_internal

        session_factory = async_sessionmaker(async_engine, class_=AsyncSession, expire_on_commit=False)
        tag = uuid.uuid4().hex[:10]
        email_prefix = f"conc-resched-{tag}-"
        shop, service, stylist = await self._seed_fixture(session_factory, tag)
        target_date = _next_working_date(9)
        ctx = ShopContext(shop_id=shop.id, shop_slug=shop.slug, shop_name=shop.name)

        try:
            b1_start = datetime.combine(target_date, time(9, 0), tzinfo=timezone.utc)
            b2_start = datetime.combine(target_date, time(9, 30), tzinfo=timezone.utc)
            async with session_factory() as seed_session:
                b1 = Booking(
                    shop_id=shop.id,
                    service_id=service.id,
                    stylist_id=stylist.id,
                    customer_name="Booking 1",
                    start_at_utc=b1_start,
                    end_at_utc=b1_start + timedelta(minutes=30),
                    status=BookingStatus.CONFIRMED,
                )
                b2 = Booking(
                    shop_id=shop.id,
                    service_id=service.id,
                    stylist_id=stylist.id,
                    customer_name="Booking 2",
                    start_at_utc=b2_start,
                    end_at_utc=b2_start + timedelta(minutes=30),
                    status=BookingStatus.CONFIRMED,
                )
                seed_session.add_all([b1, b2])
                await seed_session.commit()
                b1_id, b2_id = b1.id, b2.id

            barrier = asyncio.Barrier(2)

            async def _move(booking_id: uuid.UUID):
                payload = OwnerRescheduleRequest(
                    booking_id=booking_id,
                    stylist_id=stylist.id,
                    date=target_date.isoformat(),
                    start_time="14:00",
                    tz_offset_minutes=0,
                )
                async with session_factory() as session:
                    await barrier.wait()
                    return await _reschedule_owner_booking_internal(payload, session, ctx)

            results = await asyncio.gather(_move(b1_id), _move(b2_id), return_exceptions=True)

            successes = [r for r in results if isinstance(r, dict) and r.get("ok") is True]
            conflicts = [r for r in results if isinstance(r, HTTPException) and r.status_code == 409]
            assert len(successes) == 1
            assert len(conflicts) == 1

            async with session_factory() as verify_session:
                slot_start = datetime.combine(target_date, time(14, 0), tzinfo=timezone.utc)
                count_res = await verify_session.execute(
                    text(
                        "SELECT COUNT(*) FROM bookings "
                        "WHERE shop_id = :shop_id AND stylist_id = :stylist_id "
                        "AND start_at_utc = :slot_start AND status IN ('HOLD', 'CONFIRMED')"
                    ),
                    {"shop_id": shop.id, "stylist_id": stylist.id, "slot_start": slot_start},
                )
                assert count_res.scalar_one() == 1
        finally:
            await self._cleanup_fixture(session_factory, shop.id, email_prefix)

    @pytest.mark.asyncio
    @pytest.mark.filterwarnings(
        "ignore:SELECT statement has a cartesian product between FROM element.*:sqlalchemy.exc.SAWarning"
    )
    async def test_back_to_back_and_rebook_after_cancelled_and_expired_hold(self, async_engine, monkeypatch):
        from app import main as app_main
        from app.main import ConfirmRequest, HoldRequest, confirm_booking, create_hold

        async def _noop_email(*args, **kwargs):
            return None

        async def _noop_sms(*args, **kwargs):
            return None

        monkeypatch.setattr(app_main, "send_booking_email_with_ics", _noop_email)
        monkeypatch.setattr(app_main, "send_sms", _noop_sms)

        session_factory = async_sessionmaker(async_engine, class_=AsyncSession, expire_on_commit=False)
        tag = uuid.uuid4().hex[:10]
        email_prefix = f"conc-rebook-{tag}-"
        shop, service, stylist = await self._seed_fixture(session_factory, tag)
        target_date = _next_working_date(11)
        ctx = ShopContext(shop_id=shop.id, shop_slug=shop.slug, shop_name=shop.name)

        try:
            # 1. Back-to-back bookings: 10:00-10:30 and 10:30-11:00 must both succeed.
            async with session_factory() as s1:
                hold1 = await create_hold(
                    HoldRequest(
                        service_id=service.id,
                        stylist_id=stylist.id,
                        date=target_date.isoformat(),
                        start_time="10:00",
                        tz_offset_minutes=0,
                        customer_name="Back To Back 1",
                        customer_email=f"{email_prefix}1@example.com",
                    ),
                    session=s1,
                    ctx=ctx,
                )
                conf1 = await confirm_booking(ConfirmRequest(booking_id=hold1.booking_id), session=s1)
                assert conf1.status == BookingStatus.CONFIRMED

            async with session_factory() as s2:
                hold2 = await create_hold(
                    HoldRequest(
                        service_id=service.id,
                        stylist_id=stylist.id,
                        date=target_date.isoformat(),
                        start_time="10:30",
                        tz_offset_minutes=0,
                        customer_name="Back To Back 2",
                        customer_email=f"{email_prefix}2@example.com",
                    ),
                    session=s2,
                    ctx=ctx,
                )
                conf2 = await confirm_booking(ConfirmRequest(booking_id=hold2.booking_id), session=s2)
                assert conf2.status == BookingStatus.CONFIRMED

            # 2. Cancel 10:00-10:30, then rebook exact same 10:00-10:30 slot.
            async with session_factory() as cancel_session:
                await cancel_session.execute(
                    text("UPDATE bookings SET status = 'CANCELLED' WHERE id = :bid"),
                    {"bid": hold1.booking_id},
                )
                await cancel_session.commit()

            async with session_factory() as rebook_session:
                hold_rebooked = await create_hold(
                    HoldRequest(
                        service_id=service.id,
                        stylist_id=stylist.id,
                        date=target_date.isoformat(),
                        start_time="10:00",
                        tz_offset_minutes=0,
                        customer_name="Rebooked",
                        customer_email=f"{email_prefix}3@example.com",
                    ),
                    session=rebook_session,
                    ctx=ctx,
                )
                conf_rebooked = await confirm_booking(
                    ConfirmRequest(booking_id=hold_rebooked.booking_id),
                    session=rebook_session,
                )
                assert conf_rebooked.status == BookingStatus.CONFIRMED

            # 3. Expired HOLD still marked HOLD at 13:00-13:30 should expire & allow new booking.
            exp_start = datetime.combine(target_date, time(13, 0), tzinfo=timezone.utc)
            async with session_factory() as seed_exp:
                expired_hold = Booking(
                    shop_id=shop.id,
                    service_id=service.id,
                    stylist_id=stylist.id,
                    customer_name="Stale Hold",
                    start_at_utc=exp_start,
                    end_at_utc=exp_start + timedelta(minutes=30),
                    status=BookingStatus.HOLD,
                    hold_expires_at_utc=datetime.now(timezone.utc) - timedelta(minutes=5),
                )
                seed_exp.add(expired_hold)
                await seed_exp.commit()
                expired_id = expired_hold.id

            async with session_factory() as s4:
                hold_after_exp = await create_hold(
                    HoldRequest(
                        service_id=service.id,
                        stylist_id=stylist.id,
                        date=target_date.isoformat(),
                        start_time="13:00",
                        tz_offset_minutes=0,
                        customer_name="Fresh Hold",
                        customer_email=f"{email_prefix}4@example.com",
                    ),
                    session=s4,
                    ctx=ctx,
                )
                assert hold_after_exp.status == BookingStatus.HOLD

            async with session_factory() as verify_session:
                exp_row = await verify_session.execute(
                    text("SELECT status::text FROM bookings WHERE id = :bid"),
                    {"bid": expired_id},
                )
                assert exp_row.scalar_one() == "EXPIRED"

                active_res = await verify_session.execute(
                    text(
                        "SELECT COUNT(*) FROM bookings "
                        "WHERE shop_id = :shop_id AND stylist_id = :stylist_id "
                        "AND status IN ('HOLD', 'CONFIRMED')"
                    ),
                    {"shop_id": shop.id, "stylist_id": stylist.id},
                )
                assert active_res.scalar_one() == 3
        finally:
            await self._cleanup_fixture(session_factory, shop.id, email_prefix)
