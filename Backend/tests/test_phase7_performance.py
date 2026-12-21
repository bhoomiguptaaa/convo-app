"""Phase 7 performance & O(1) query-count regression tests (DB-free).

Verifies that availability lookups, owner schedules, customer booking tracking,
and service booking listings execute in constant O(1) queries regardless of N
(stylists/bookings count), enforce shop_id scoping, and handle empty inputs.
"""

import asyncio
from datetime import date, datetime, time, timedelta, timezone
import os
import sys
import threading
import time as py_time
from types import SimpleNamespace
import uuid

from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException
import httpx
import jwt
import pytest
from sqlalchemy.dialects import postgresql

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import clerk_auth, main as app_main
from app import public_booking, routes_scoped
from app.core.db import prepare_async_database_url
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


def _generate_rsa_keypair(kid: str) -> tuple:
    """Create an ephemeral RS256 keypair and JWK dictionary in memory."""
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk_dict = jwt.algorithms.RSAAlgorithm.to_jwk(private_key.public_key(), as_dict=True)
    jwk_dict.update({"kid": kid, "use": "sig", "alg": "RS256"})
    return private_key, jwk_dict


def _sign_clerk_jwt(
    private_key,
    *,
    kid: str | None = "key-1",
    sub: str = "user_test_1",
    iss: str = "https://clerk.example.com",
    exp_offset_seconds: int = 300,
) -> str:
    """Sign an RS256 test JWT matching Clerk's issuer/kid format."""
    headers = {"kid": kid} if kid is not None else {}
    now_ts = int(datetime.now(timezone.utc).timestamp())
    return jwt.encode(
        {"sub": sub, "iss": iss, "exp": now_ts + exp_offset_seconds},
        private_key,
        algorithm="RS256",
        headers=headers,
    )


class TestClerkJwksCache:
    """DB-free unit tests for monotonic TTL JWKS caching, locking, rotation, and safety."""

    @pytest.fixture(autouse=True)
    def _reset_jwks_cache(self):
        clerk_auth.clear_jwks_cache()
        yield
        clerk_auth.clear_jwks_cache()

    @staticmethod
    def _patch_settings(
        monkeypatch,
        *,
        ttl: int = 3600,
        cooldown: int = 30,
        frontend_api: str = "clerk.example.com",
    ):
        fake_settings = SimpleNamespace(
            clerk_secret_key="sk_test_dummy",
            clerk_frontend_api=frontend_api,
            clerk_jwks_ttl_seconds=ttl,
            clerk_jwks_refresh_cooldown_seconds=cooldown,
        )
        monkeypatch.setattr(clerk_auth, "get_settings", lambda: fake_settings)
        return fake_settings

    @staticmethod
    def _install_mock_httpx(monkeypatch, handler):
        calls = {"count": 0}
        count_lock = threading.Lock()

        class _FakeResponse:
            def __init__(self, status_code: int, payload, text: str = ""):
                self.status_code = status_code
                self._payload = payload
                self.text = text

            def raise_for_status(self) -> None:
                if self.status_code >= 400:
                    req = httpx.Request("GET", "https://api.clerk.com/v1/jwks")
                    resp = httpx.Response(self.status_code, text=self.text, request=req)
                    raise httpx.HTTPStatusError(
                        f"HTTP {self.status_code}",
                        request=req,
                        response=resp,
                    )

            def json(self):
                return self._payload

        class _FakeHttpxClient:
            def __init__(self, *args, **kwargs):
                pass

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def get(self, url: str, headers: dict | None = None):
                with count_lock:
                    calls["count"] += 1
                    idx = calls["count"]
                status_code, payload = handler(idx, url, headers)
                return _FakeResponse(status_code, payload, text=str(payload))

        monkeypatch.setattr(clerk_auth.httpx, "Client", _FakeHttpxClient)
        return calls

    def test_jwks_cache_ttl_hit_and_expiry_uses_monotonic_clock(self, monkeypatch):
        self._patch_settings(monkeypatch, ttl=3600, cooldown=30)
        priv1, jwk1 = _generate_rsa_keypair("key-1")
        token = _sign_clerk_jwt(priv1, kid="key-1", sub="user_ttl")

        clock = {"now": 100.0}
        monkeypatch.setattr(clerk_auth.time, "monotonic", lambda: clock["now"])
        calls = self._install_mock_httpx(monkeypatch, lambda idx, url, hdrs: (200, {"keys": [jwk1]}))

        # Cold fetch -> 1 upstream call; subsequent verifications within TTL reuse cache
        for dt in (0.0, 50.0, 1800.0, 3599.0):
            clock["now"] = 100.0 + dt
            decoded = clerk_auth.verify_clerk_token(token)
            assert decoded["sub"] == "user_ttl"
        assert calls["count"] == 1

        # Advance monotonic clock past TTL (3600s) -> triggers exactly 1 refresh fetch
        clock["now"] = 100.0 + 3600.0
        decoded_after_ttl = clerk_auth.verify_clerk_token(token)
        assert decoded_after_ttl["sub"] == "user_ttl"
        assert calls["count"] == 2

    @pytest.mark.asyncio
    async def test_jwks_single_flight_concurrency_10_cold_requests_one_fetch(self, monkeypatch):
        self._patch_settings(monkeypatch, ttl=3600, cooldown=30)
        priv1, jwk1 = _generate_rsa_keypair("key-conc")
        token = _sign_clerk_jwt(priv1, kid="key-conc", sub="user_conc")

        def _slow_fetch(idx: int, url: str, hdrs: dict | None):
            py_time.sleep(0.05)
            return 200, {"keys": [jwk1]}

        calls = self._install_mock_httpx(monkeypatch, _slow_fetch)

        results = await asyncio.gather(
            *(asyncio.to_thread(clerk_auth.verify_clerk_token, token) for _ in range(10))
        )

        assert len(results) == 10
        assert all(r["sub"] == "user_conc" for r in results)
        assert calls["count"] == 1

    def test_jwks_key_rotation_and_unknown_kid_cooldown_prevent_refresh_storms(self, monkeypatch):
        self._patch_settings(monkeypatch, ttl=3600, cooldown=30)
        priv1, jwk1 = _generate_rsa_keypair("key-1")
        priv2, jwk2 = _generate_rsa_keypair("key-2")
        token1 = _sign_clerk_jwt(priv1, kid="key-1", sub="user_1")
        token2 = _sign_clerk_jwt(priv2, kid="key-2", sub="user_2")

        clock = {"now": 100.0}
        monkeypatch.setattr(clerk_auth.time, "monotonic", lambda: clock["now"])

        current_jwks = {"payload": {"keys": [jwk1]}}
        calls = self._install_mock_httpx(
            monkeypatch,
            lambda idx, url, hdrs: (200, current_jwks["payload"]),
        )

        # Warm cache with key-1
        assert clerk_auth.verify_clerk_token(token1)["sub"] == "user_1"
        assert calls["count"] == 1

        # Forged/unknown kids within 30s cooldown must NOT trigger upstream refresh
        for idx in range(5):
            clock["now"] = 105.0 + idx
            bogus_token = _sign_clerk_jwt(priv2, kid=f"bogus-{idx}")
            with pytest.raises(HTTPException) as exc_info:
                clerk_auth.verify_clerk_token(bogus_token)
            assert exc_info.value.status_code == 401
        assert calls["count"] == 1

        # After cooldown elapses, Clerk rotates to key-2 -> 1 forced refresh succeeds
        clock["now"] = 131.0
        current_jwks["payload"] = {"keys": [jwk2]}
        assert clerk_auth.verify_clerk_token(token2)["sub"] == "user_2"
        assert calls["count"] == 2

        # Subsequent key-2 verification hits warm cache
        clock["now"] = 132.0
        assert clerk_auth.verify_clerk_token(token2)["sub"] == "user_2"
        assert calls["count"] == 2

        # Unknown kid right after rotation is throttled again by cooldown
        clock["now"] = 135.0
        with pytest.raises(HTTPException) as exc_info2:
            clerk_auth.verify_clerk_token(_sign_clerk_jwt(priv1, kid="still-unknown"))
        assert exc_info2.value.status_code == 401
        assert calls["count"] == 2

    def test_jwks_upstream_failure_and_empty_payload_never_poison_cache(self, monkeypatch):
        self._patch_settings(monkeypatch, ttl=3600, cooldown=30)
        priv1, jwk1 = _generate_rsa_keypair("key-1")
        priv2, jwk2 = _generate_rsa_keypair("key-2")
        token1 = _sign_clerk_jwt(priv1, kid="key-1", sub="user_1")
        token2 = _sign_clerk_jwt(priv2, kid="key-2", sub="user_2")

        clock = {"now": 100.0}
        monkeypatch.setattr(clerk_auth.time, "monotonic", lambda: clock["now"])

        responses = [
            (200, {"keys": []}),          # 1. Malformed/empty payload on cold cache -> 502
            (500, {"error": "down"}),     # 2. HTTP 500 on cold cache -> 502
            (200, {"keys": [jwk1]}),      # 3. Valid initial JWKS -> cached
            (200, {"keys": []}),          # 4. Post-TTL malformed payload -> keep serving stale jwk1
            (200, {"keys": [jwk2]}),      # 5. Recovery after cooldown -> refreshes to jwk2
        ]
        calls = self._install_mock_httpx(monkeypatch, lambda idx, url, hdrs: responses[idx - 1])

        # 1 & 2: Cold failures reject with 502 and never poison cache
        with pytest.raises(HTTPException) as exc1:
            clerk_auth.verify_clerk_token(token1)
        assert exc1.value.status_code == 502
        assert clerk_auth._cached_jwks is None

        with pytest.raises(HTTPException) as exc2:
            clerk_auth.verify_clerk_token(token1)
        assert exc2.value.status_code == 502
        assert clerk_auth._cached_jwks is None

        # 3: Recovers cleanly on valid response
        assert clerk_auth.verify_clerk_token(token1)["sub"] == "user_1"
        assert calls["count"] == 3

        # 4: Post-TTL malformed response preserves stale keys without extending TTL
        clock["now"] = 3800.0
        assert clerk_auth.verify_clerk_token(token1)["sub"] == "user_1"
        assert calls["count"] == 4
        assert clerk_auth._cached_jwks == {"keys": [jwk1]}
        assert clerk_auth._cached_jwks_expires_at < clock["now"]

        # 5: Once failure cooldown passes, refreshes to jwk2 cleanly
        clock["now"] = 3835.0
        assert clerk_auth.verify_clerk_token(token2)["sub"] == "user_2"
        assert calls["count"] == 5

    def test_jwks_invalid_header_rejected_before_upstream_fetch(self, monkeypatch):
        self._patch_settings(monkeypatch, ttl=3600, cooldown=30)
        priv1, _ = _generate_rsa_keypair("key-1")
        calls = self._install_mock_httpx(monkeypatch, lambda idx, url, hdrs: (500, {}))

        with pytest.raises(HTTPException) as exc1:
            clerk_auth.verify_clerk_token("not-a-jwt")
        assert exc1.value.status_code == 401

        no_kid_token = _sign_clerk_jwt(priv1, kid=None)
        with pytest.raises(HTTPException) as exc2:
            clerk_auth.verify_clerk_token(no_kid_token)
        assert exc2.value.status_code == 401
        assert calls["count"] == 0

    def test_jwks_ttl_and_cooldown_clamping(self):
        assert clerk_auth._resolve_ttl_seconds(SimpleNamespace(clerk_jwks_ttl_seconds=0)) == 3600
        assert clerk_auth._resolve_ttl_seconds(SimpleNamespace(clerk_jwks_ttl_seconds=-10)) == 3600
        assert clerk_auth._resolve_ttl_seconds(SimpleNamespace(clerk_jwks_ttl_seconds="invalid")) == 3600
        assert clerk_auth._resolve_ttl_seconds(SimpleNamespace(clerk_jwks_ttl_seconds=999999)) == 86400
        assert clerk_auth._resolve_ttl_seconds(SimpleNamespace(clerk_jwks_ttl_seconds=120)) == 120

        assert clerk_auth._resolve_cooldown_seconds(SimpleNamespace(clerk_jwks_refresh_cooldown_seconds=-5)) == 30
        assert clerk_auth._resolve_cooldown_seconds(SimpleNamespace(clerk_jwks_refresh_cooldown_seconds=99999)) == 3600
        assert clerk_auth._resolve_cooldown_seconds(SimpleNamespace(clerk_jwks_refresh_cooldown_seconds=45)) == 45

    def test_clerk_frontend_api_normalization_strips_scheme_and_trailing_slash(self, monkeypatch):
        assert (
            clerk_auth._build_clerk_issuer("https://peaceful-antelope-1054.clerk.accounts.dev/")
            == "https://peaceful-antelope-1054.clerk.accounts.dev"
        )
        assert (
            clerk_auth._build_clerk_jwks_url("  http://peaceful-antelope-1054.clerk.accounts.dev// ")
            == "https://peaceful-antelope-1054.clerk.accounts.dev/.well-known/jwks.json"
        )

        self._patch_settings(
            monkeypatch,
            frontend_api="https://clerk.example.com/",
        )
        priv, jwk = _generate_rsa_keypair("key-norm")
        token = _sign_clerk_jwt(priv, kid="key-norm", sub="user_norm")
        self._install_mock_httpx(monkeypatch, lambda idx, url, hdrs: (200, {"keys": [jwk]}))
        decoded = clerk_auth.verify_clerk_token(token)
        assert decoded["sub"] == "user_norm"


class TestDeployDatabaseUrlNormalization:
    """Unit tests for prepare_async_database_url Neon/Render compatibility."""

    def test_neon_url_converts_scheme_strips_params_and_enables_ssl(self):
        raw = (
            "postgresql://user:pass@ep-cool.neon.tech/neondb"
            "?sslmode=require&channel_binding=require"
        )
        normalized, connect_args = prepare_async_database_url(raw)
        assert normalized == "postgresql+asyncpg://user:pass@ep-cool.neon.tech/neondb"
        assert connect_args == {"ssl": "require"}

    def test_postgres_scheme_converts_to_asyncpg(self):
        raw = "postgres://user:pass@db.example.com:5432/convo"
        normalized, connect_args = prepare_async_database_url(raw)
        assert normalized == "postgresql+asyncpg://user:pass@db.example.com:5432/convo"
        assert connect_args == {}

    def test_local_asyncpg_url_stays_untouched(self):
        raw = "postgresql+asyncpg://localhost:5432/convo_test"
        normalized, connect_args = prepare_async_database_url(raw)
        assert normalized == raw
        assert connect_args == {}

    def test_sslmode_disable_produces_empty_connect_args(self):
        raw = "postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=disable"
        normalized, connect_args = prepare_async_database_url(raw)
        assert normalized == "postgresql+asyncpg://user:pass@ep-cool.neon.tech/neondb"
        assert connect_args == {}

    def test_neon_host_without_sslmode_enables_ssl(self):
        raw = "postgresql://user:pass@ep-cool.us-east-2.aws.neon.tech/neondb"
        normalized, connect_args = prepare_async_database_url(raw)
        assert normalized == "postgresql+asyncpg://user:pass@ep-cool.us-east-2.aws.neon.tech/neondb"
        assert connect_args == {"ssl": "require"}

    def test_preserves_compatible_query_params(self):
        raw = "postgresql://user:pass@db.example.com/convo?sslmode=verify-full&application_name=convo"
        normalized, connect_args = prepare_async_database_url(raw)
        assert normalized == "postgresql+asyncpg://user:pass@db.example.com/convo?application_name=convo"
        assert connect_args == {"ssl": "require"}


class TestShopTimezoneAndDemoSeed:
    """DB-free tests for shop timezone resolution, seed timing consistency, and cab quote fallback."""

    def test_compute_shop_booking_window_respects_est_and_edt(self):
        from scripts.seed_demo_salon import compute_shop_booking_window

        # Winter EST (-05:00): 10:00 AM New York == 15:00 UTC
        est_start, est_end = compute_shop_booking_window(
            base_local_date=date(2026, 1, 15),
            day_offset=0,
            hour=10,
            minute=0,
            duration_minutes=150,
            shop_timezone="America/New_York",
        )
        assert est_start == datetime(2026, 1, 15, 15, 0, tzinfo=timezone.utc)
        assert est_end == datetime(2026, 1, 15, 17, 30, tzinfo=timezone.utc)

        # Summer EDT (-04:00): 10:00 AM New York == 14:00 UTC
        edt_start, edt_end = compute_shop_booking_window(
            base_local_date=date(2026, 7, 15),
            day_offset=0,
            hour=10,
            minute=0,
            duration_minutes=60,
            shop_timezone="America/New_York",
        )
        assert edt_start == datetime(2026, 7, 15, 14, 0, tzinfo=timezone.utc)
        assert edt_end == datetime(2026, 7, 15, 15, 0, tzinfo=timezone.utc)

    def test_resolve_shop_tz_offset_uses_shop_timezone_when_omitted(self):
        ctx = ShopContext(
            shop_id=2,
            shop_slug="atelier-studio",
            shop_name="Atelier Hair Studio",
            timezone="America/New_York",
            source=ShopResolutionSource.URL_SLUG,
        )
        assert routes_scoped._resolve_shop_tz_offset(ctx, date(2026, 1, 15), None) == -300
        assert routes_scoped._resolve_shop_tz_offset(ctx, date(2026, 7, 15), None) == -240
        assert routes_scoped._resolve_shop_tz_offset(ctx, date(2026, 7, 15), -420) == -420

    @pytest.mark.asyncio
    async def test_cab_route_pricing_falls_back_to_mock_without_maps_key(self, monkeypatch):
        from decimal import Decimal
        from app import cab_booking
        from app.cab_models import CabPricingRule, CabVehicleType

        monkeypatch.setattr(cab_booking.settings, "google_maps_api_key", None)
        rule = CabPricingRule(
            shop_id=2,
            per_mile_rate=Decimal("4.00"),
            rounding_step=Decimal("5.00"),
            minimum_fare=Decimal("15.00"),
            currency="USD",
            vehicle_multipliers={"SEDAN_4": 1.0, "SUV": 1.3, "VAN": 1.5},
            active=True,
        )
        quote = await cab_booking.calculate_route_and_price(
            pickup_text="JFK Airport Terminal 4",
            drop_text="Midtown Manhattan",
            pricing_rule=rule,
            vehicle_type=CabVehicleType.SEDAN_4,
        )
        assert float(quote["distance_miles"]) > 0
        assert int(quote["duration_minutes"]) > 0
        assert float(quote["final_price"]) >= 15.0

    def test_demo_seed_cab_constants_present(self):
        from scripts.seed_demo_salon import (
            DEMO_CAB_BOOKINGS,
            DEMO_CAB_DRIVERS,
            DEMO_CAB_SHOP_SLUG,
        )

        assert DEMO_CAB_SHOP_SLUG == "metro-cab"
        assert len(DEMO_CAB_DRIVERS) == 2
        assert len(DEMO_CAB_BOOKINGS) == 2
