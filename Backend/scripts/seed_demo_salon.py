#!/usr/bin/env python3
"""
Idempotent demo salon seed script for local Postgres or Neon deployments.

Seeds a portfolio-ready salon tenant (`atelier-studio` / "Atelier Hair Studio")
with services, stylists (with bcrypt employee PINs), active promos, sample
bookings spanning recent/upcoming dates, customers, and owner call summaries.

Usage:
    python3 Backend/scripts/seed_demo_salon.py
    python3 Backend/scripts/seed_demo_salon.py --owner-user-id user_2abc123...
    DATABASE_URL="postgresql://..." python3 Backend/scripts/seed_demo_salon.py --pin 1234
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys
import uuid
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.cab_models import (  # noqa: E402
    CabBooking,
    CabBookingChannel,
    CabBookingStatus,
    CabDriver,
    CabDriverStatus,
    CabOwner,
    CabPricingRule,
    CabVehicleType,
)
from app.core.config import get_settings  # noqa: E402
from app.core.db import prepare_async_database_url  # noqa: E402
from app.employee_auth import hash_pin  # noqa: E402
from app.models import (  # noqa: E402
    AppointmentStatus,
    Booking,
    BookingStatus,
    CallSummary,
    CallSummaryStatus,
    Customer,
    CustomerShopProfile,
    Promo,
    PromoDiscountType,
    PromoTriggerPoint,
    PromoType,
    Service,
    Shop,
    ShopMember,
    ShopMemberRole,
    ShopPhoneNumber,
    Stylist,
    StylistSpecialty,
)

DEMO_SHOP_SLUG = "atelier-studio"
DEMO_SHOP_NAME = "Atelier Hair Studio"
DEMO_SHOP_TIMEZONE = "America/New_York"
DEMO_SHOP_ADDRESS = "214 Mercer St, Suite 3B, New York, NY 10012"
DEMO_SHOP_CATEGORY = "salon"
DEMO_SHOP_PHONE = "+15550192834"
DEMO_SHOP_LAT = 40.7265
DEMO_SHOP_LON = -73.9977
DEMO_PHONE_LABEL = "Main Reception"

DEMO_CAB_SHOP_SLUG = "metro-cab"
DEMO_CAB_SHOP_NAME = "Metro City Cab"
DEMO_CAB_SHOP_TIMEZONE = "America/New_York"
DEMO_CAB_SHOP_ADDRESS = "350 5th Ave, New York, NY 10118"
DEMO_CAB_SHOP_CATEGORY = "cab"
DEMO_CAB_SHOP_PHONE = "+15550192900"
DEMO_CAB_LAT = 40.7484
DEMO_CAB_LON = -73.9857

DEMO_CAB_DRIVERS: list[dict[str, str]] = [
    {"name": "Carlos Mendez", "phone": "+15550192911"},
    {"name": "Hannah Kim", "phone": "+15550192912"},
]

DEMO_CAB_BOOKINGS: list[dict[str, Any]] = [
    {
        "key": "cab-booking-1",
        "day_offset": 1,
        "hour": 9,
        "minute": 30,
        "pickup_text": "JFK Airport Terminal 4",
        "drop_text": "Midtown Manhattan",
        "vehicle_type": CabVehicleType.SEDAN_4,
        "distance_miles": Decimal("18.0"),
        "duration_minutes": 45,
        "raw_price": Decimal("72.00"),
        "final_price": Decimal("75.00"),
        "status": CabBookingStatus.CONFIRMED,
        "customer_name": "Claire Bennett",
        "customer_email": "claire.bennett@example.com",
        "customer_phone": "+15550192921",
        "driver_name": "Carlos Mendez",
    },
    {
        "key": "cab-booking-2",
        "day_offset": 1,
        "hour": 14,
        "minute": 15,
        "pickup_text": "214 Mercer St, New York, NY",
        "drop_text": "Newark Liberty Airport (EWR)",
        "vehicle_type": CabVehicleType.SUV,
        "distance_miles": Decimal("15.5"),
        "duration_minutes": 38,
        "raw_price": Decimal("80.60"),
        "final_price": Decimal("80.00"),
        "status": CabBookingStatus.PENDING,
        "customer_name": "David Morales",
        "customer_email": "david.morales@example.com",
        "customer_phone": "+15550192922",
        "driver_name": None,
    },
]

DEMO_SERVICES: list[dict[str, Any]] = [
    {"name": "Signature Haircut", "duration_minutes": 60, "price_cents": 8500},
    {"name": "Balayage & Gloss", "duration_minutes": 150, "price_cents": 24000},
    {"name": "Blowout & Style", "duration_minutes": 45, "price_cents": 6500},
    {"name": "Beard Trim & Hot Towel", "duration_minutes": 30, "price_cents": 4000},
    {"name": "Keratin Smoothing", "duration_minutes": 120, "price_cents": 28000},
    {"name": "Express Root Touch-Up", "duration_minutes": 75, "price_cents": 11500},
]

DEMO_STYLISTS: list[dict[str, Any]] = [
    {
        "name": "Elena Rostova",
        "work_start": time(9, 0),
        "work_end": time(18, 0),
        "specialties": ["balayage", "color", "gloss"],
    },
    {
        "name": "Marcus Vance",
        "work_start": time(10, 0),
        "work_end": time(19, 0),
        "specialties": ["haircut", "beard", "fade"],
    },
    {
        "name": "Priya Nair",
        "work_start": time(9, 0),
        "work_end": time(17, 0),
        "specialties": ["keratin", "blowout", "styling"],
    },
    {
        "name": "Devon Brooks",
        "work_start": time(11, 0),
        "work_end": time(20, 0),
        "specialties": ["color", "root-touch-up", "haircut"],
    },
]

DEMO_PROMOS: list[dict[str, Any]] = [
    {
        "type": PromoType.FIRST_USER_PROMO,
        "trigger_point": PromoTriggerPoint.AT_CHAT_START,
        "discount_type": PromoDiscountType.PERCENT,
        "discount_value": 15,
        "constraints_json": {"code": "WELCOME15", "min_spend_cents": 5000},
        "custom_copy": "Welcome to Atelier Hair Studio — use WELCOME15 for 15% off your first visit.",
        "priority": 10,
    },
    {
        "type": PromoType.DAILY_PROMO,
        "trigger_point": PromoTriggerPoint.AFTER_SERVICE_SELECTED,
        "discount_type": PromoDiscountType.FIXED,
        "discount_value": 1000,
        "constraints_json": {"code": "MIDWEEK10", "days": ["TUE", "WED", "THU"]},
        "custom_copy": "Midweek glow: take $10 off Tuesday–Thursday visits with MIDWEEK10.",
        "priority": 5,
    },
]

DEMO_CUSTOMERS: list[dict[str, str]] = [
    {"name": "Maya Lin", "email": "maya.lin@example.com", "phone": "+15550191001", "preferred_stylist": "Elena Rostova"},
    {"name": "Liam Carter", "email": "liam.carter@example.com", "phone": "+15550191002", "preferred_stylist": "Marcus Vance"},
    {"name": "Sofia Patel", "email": "sofia.patel@example.com", "phone": "+15550191003", "preferred_stylist": "Priya Nair"},
    {"name": "Noah Alvarez", "email": "noah.alvarez@example.com", "phone": "+15550191004", "preferred_stylist": "Marcus Vance"},
    {"name": "Chloe Bennett", "email": "chloe.bennett@example.com", "phone": "+15550191005", "preferred_stylist": "Devon Brooks"},
    {"name": "Ethan Brooks", "email": "ethan.brooks@example.com", "phone": "+15550191006", "preferred_stylist": "Elena Rostova"},
]

DEMO_BOOKINGS: list[dict[str, Any]] = [
    {
        "key": "booking-1",
        "day_offset": -3,
        "hour": 10,
        "minute": 0,
        "service": "Balayage & Gloss",
        "stylist": "Elena Rostova",
        "customer_email": "maya.lin@example.com",
        "status": BookingStatus.CONFIRMED,
        "appointment_status": AppointmentStatus.COMPLETED,
        "promo_code": None,
        "discount_cents": 0,
    },
    {
        "key": "booking-2",
        "day_offset": -2,
        "hour": 11,
        "minute": 0,
        "service": "Signature Haircut",
        "stylist": "Marcus Vance",
        "customer_email": "liam.carter@example.com",
        "status": BookingStatus.CONFIRMED,
        "appointment_status": AppointmentStatus.COMPLETED,
        "promo_code": "WELCOME15",
        "discount_cents": 1275,
    },
    {
        "key": "booking-3",
        "day_offset": -1,
        "hour": 14,
        "minute": 0,
        "service": "Keratin Smoothing",
        "stylist": "Priya Nair",
        "customer_email": "sofia.patel@example.com",
        "status": BookingStatus.CONFIRMED,
        "appointment_status": AppointmentStatus.COMPLETED,
        "promo_code": None,
        "discount_cents": 0,
    },
    {
        "key": "booking-4",
        "day_offset": 0,
        "hour": 10,
        "minute": 0,
        "service": "Express Root Touch-Up",
        "stylist": "Devon Brooks",
        "customer_email": "chloe.bennett@example.com",
        "status": BookingStatus.CONFIRMED,
        "appointment_status": AppointmentStatus.SCHEDULED,
        "promo_code": None,
        "discount_cents": 0,
    },
    {
        "key": "booking-5",
        "day_offset": 0,
        "hour": 13,
        "minute": 0,
        "service": "Beard Trim & Hot Towel",
        "stylist": "Marcus Vance",
        "customer_email": "noah.alvarez@example.com",
        "status": BookingStatus.CONFIRMED,
        "appointment_status": AppointmentStatus.IN_PROGRESS,
        "promo_code": None,
        "discount_cents": 0,
    },
    {
        "key": "booking-6",
        "day_offset": 1,
        "hour": 11,
        "minute": 0,
        "service": "Signature Haircut",
        "stylist": "Elena Rostova",
        "customer_email": "ethan.brooks@example.com",
        "status": BookingStatus.CONFIRMED,
        "appointment_status": AppointmentStatus.SCHEDULED,
        "promo_code": None,
        "discount_cents": 0,
    },
    {
        "key": "booking-7",
        "day_offset": 2,
        "hour": 15,
        "minute": 0,
        "service": "Blowout & Style",
        "stylist": "Priya Nair",
        "customer_email": "maya.lin@example.com",
        "status": BookingStatus.CONFIRMED,
        "appointment_status": AppointmentStatus.SCHEDULED,
        "promo_code": "MIDWEEK10",
        "discount_cents": 1000,
    },
]

DEMO_CALL_SUMMARIES: list[dict[str, Any]] = [
    {
        "call_sid": "CA_ATELIER_DEMO_001",
        "customer_name": "Maya Lin",
        "customer_phone": "+15550191001",
        "service": "Balayage & Gloss",
        "stylist": "Elena Rostova",
        "day_offset": -3,
        "time_str": "10:00",
        "booking_status": CallSummaryStatus.CONFIRMED,
        "key_notes": "- Requested warm caramel dimension\n- Confirmed ammonia-free gloss preference",
        "transcript": (
            "Caller: Hi, can I book a balayage and gloss with Elena?\n"
            "Assistant: I have 10:00 AM open with Elena Rostova. Shall I lock that in?\n"
            "Caller: Yes please, Maya Lin, phone 555-019-1001."
        ),
    },
    {
        "call_sid": "CA_ATELIER_DEMO_002",
        "customer_name": "Chloe Bennett",
        "customer_phone": "+15550191005",
        "service": "Express Root Touch-Up",
        "stylist": "Devon Brooks",
        "day_offset": 0,
        "time_str": "10:00",
        "booking_status": CallSummaryStatus.CONFIRMED,
        "key_notes": "- Asked whether express touch-up fits before an afternoon flight\n- Confirmed 75-minute slot",
        "transcript": (
            "Caller: Do you have a morning express root touch-up today?\n"
            "Assistant: Devon Brooks is open at 10:00 AM for 75 minutes.\n"
            "Caller: Perfect, book me under Chloe Bennett."
        ),
    },
    {
        "call_sid": "CA_ATELIER_DEMO_003",
        "customer_name": "Jordan Rivera",
        "customer_phone": "+15550191099",
        "service": "Keratin Smoothing",
        "stylist": "Priya Nair",
        "day_offset": 3,
        "time_str": "11:00",
        "booking_status": CallSummaryStatus.FOLLOW_UP,
        "key_notes": "- Checking sulfate-free aftercare pricing\n- Wants Saturday morning callback if a 2-hour slot opens",
        "transcript": (
            "Caller: Hi, I am interested in keratin smoothing with Priya this weekend.\n"
            "Assistant: Saturday morning is currently full; would you like a follow-up if an opening appears?\n"
            "Caller: Yes, please text or call me back at 555-019-1099."
        ),
    },
]


def _resolve_database_url(cli_url: str | None) -> str:
    raw = (cli_url or os.getenv("DATABASE_URL") or get_settings().database_url or "").strip()
    if not raw:
        raise ValueError("DATABASE_URL must be provided via --database-url, environment, or .env")
    return raw


async def _ensure_shop(session: AsyncSession) -> tuple[Shop, bool]:
    existing = await session.scalar(select(Shop).where(Shop.slug == DEMO_SHOP_SLUG))
    if existing is not None:
        return existing, False

    shop = Shop(
        name=DEMO_SHOP_NAME,
        slug=DEMO_SHOP_SLUG,
        timezone=DEMO_SHOP_TIMEZONE,
        address=DEMO_SHOP_ADDRESS,
        category=DEMO_SHOP_CATEGORY,
        phone_number=DEMO_SHOP_PHONE,
        latitude=DEMO_SHOP_LAT,
        longitude=DEMO_SHOP_LON,
    )
    session.add(shop)
    await session.flush()
    return shop, True


async def _ensure_phone_number(session: AsyncSession, shop: Shop) -> bool:
    existing = await session.scalar(
        select(ShopPhoneNumber).where(
            ShopPhoneNumber.shop_id == shop.id,
            ShopPhoneNumber.phone_number == DEMO_SHOP_PHONE,
        )
    )
    if existing is not None:
        return False

    global_conflict = await session.scalar(
        select(ShopPhoneNumber).where(ShopPhoneNumber.phone_number == DEMO_SHOP_PHONE)
    )
    if global_conflict is not None:
        return False

    session.add(
        ShopPhoneNumber(
            shop_id=shop.id,
            phone_number=DEMO_SHOP_PHONE,
            label=DEMO_PHONE_LABEL,
            is_primary=True,
        )
    )
    return True


async def _ensure_services(session: AsyncSession, shop: Shop) -> tuple[dict[str, Service], int]:
    result = await session.execute(select(Service).where(Service.shop_id == shop.id))
    by_name: dict[str, Service] = {svc.name: svc for svc in result.scalars().all()}
    created = 0
    for item in DEMO_SERVICES:
        if item["name"] in by_name:
            continue
        svc = Service(
            shop_id=shop.id,
            name=item["name"],
            duration_minutes=item["duration_minutes"],
            price_cents=item["price_cents"],
        )
        session.add(svc)
        await session.flush()
        by_name[svc.name] = svc
        created += 1
    return by_name, created


async def _ensure_stylists(
    session: AsyncSession, shop: Shop, demo_pin: str
) -> tuple[dict[str, Stylist], int]:
    result = await session.execute(select(Stylist).where(Stylist.shop_id == shop.id))
    by_name: dict[str, Stylist] = {stylist.name: stylist for stylist in result.scalars().all()}
    created = 0
    hashed = hash_pin(demo_pin)
    now_utc = datetime.now(timezone.utc)

    for item in DEMO_STYLISTS:
        stylist = by_name.get(item["name"])
        if stylist is None:
            stylist = Stylist(
                shop_id=shop.id,
                name=item["name"],
                work_start=item["work_start"],
                work_end=item["work_end"],
                active=True,
                pin_hash=hashed,
                pin_set_at_utc=now_utc,
            )
            session.add(stylist)
            await session.flush()
            by_name[stylist.name] = stylist
            created += 1

        existing_tags = set(
            (
                await session.execute(
                    select(StylistSpecialty.tag).where(StylistSpecialty.stylist_id == stylist.id)
                )
            )
            .scalars()
            .all()
        )
        for tag in item["specialties"]:
            if tag not in existing_tags:
                session.add(StylistSpecialty(stylist_id=stylist.id, tag=tag))

    return by_name, created


async def _ensure_promos(session: AsyncSession, shop: Shop) -> tuple[dict[str, Promo], int]:
    result = await session.execute(select(Promo).where(Promo.shop_id == shop.id))
    existing_promos = list(result.scalars().all())
    by_code: dict[str, Promo] = {}
    for promo in existing_promos:
        code = (promo.constraints_json or {}).get("code")
        if isinstance(code, str) and code:
            by_code[code] = promo

    created = 0
    for item in DEMO_PROMOS:
        code = item["constraints_json"]["code"]
        if code in by_code:
            continue
        if any(p.custom_copy == item["custom_copy"] for p in existing_promos):
            continue
        promo = Promo(
            shop_id=shop.id,
            type=item["type"],
            trigger_point=item["trigger_point"],
            service_id=None,
            discount_type=item["discount_type"],
            discount_value=item["discount_value"],
            constraints_json=item["constraints_json"],
            custom_copy=item["custom_copy"],
            active=True,
            priority=item["priority"],
        )
        session.add(promo)
        await session.flush()
        by_code[code] = promo
        created += 1
    return by_code, created


async def _ensure_customers(
    session: AsyncSession,
    shop: Shop,
    stylists_by_name: dict[str, Stylist],
) -> tuple[dict[str, Customer], int]:
    by_email: dict[str, Customer] = {}
    profiles_created = 0
    for item in DEMO_CUSTOMERS:
        customer = await session.scalar(select(Customer).where(Customer.email == item["email"]))
        if customer is None:
            pref_stylist = stylists_by_name.get(item["preferred_stylist"])
            customer = Customer(
                email=item["email"],
                phone=item["phone"],
                name=item["name"],
                preferred_stylist_id=pref_stylist.id if pref_stylist else None,
            )
            session.add(customer)
            await session.flush()
        by_email[item["email"]] = customer

        profile = await session.scalar(
            select(CustomerShopProfile).where(
                CustomerShopProfile.shop_id == shop.id,
                CustomerShopProfile.customer_id == customer.id,
            )
        )
        if profile is None:
            pref_stylist = stylists_by_name.get(item["preferred_stylist"])
            session.add(
                CustomerShopProfile(
                    customer_id=customer.id,
                    shop_id=shop.id,
                    preferred_stylist_id=pref_stylist.id if pref_stylist else None,
                    total_bookings=1,
                    total_spend_cents=8500,
                )
            )
            profiles_created += 1
    return by_email, profiles_created


def compute_shop_booking_window(
    *,
    base_local_date: date,
    day_offset: int,
    hour: int,
    minute: int,
    duration_minutes: int,
    shop_timezone: str = DEMO_SHOP_TIMEZONE,
) -> tuple[datetime, datetime]:
    """Compute timezone-aligned UTC start/end timestamps from a shop-local clock time."""
    shop_tz = ZoneInfo(shop_timezone or DEMO_SHOP_TIMEZONE)
    local_date = base_local_date + timedelta(days=day_offset)
    local_start = datetime.combine(local_date, time(hour, minute), tzinfo=shop_tz)
    start_utc = local_start.astimezone(timezone.utc)
    end_utc = start_utc + timedelta(minutes=duration_minutes)
    return start_utc, end_utc


async def _ensure_bookings(
    session: AsyncSession,
    shop: Shop,
    services_by_name: dict[str, Service],
    stylists_by_name: dict[str, Stylist],
    customers_by_email: dict[str, Customer],
    promos_by_code: dict[str, Promo],
) -> int:
    shop_tz_name = shop.timezone or DEMO_SHOP_TIMEZONE
    shop_tz = ZoneInfo(shop_tz_name)
    base_local_date = datetime.now(shop_tz).date()
    created = 0

    for item in DEMO_BOOKINGS:
        booking_uuid = uuid.uuid5(uuid.NAMESPACE_URL, f"convo:demo:{shop.slug}:{item['key']}")
        already_exists = await session.scalar(
            select(Booking.id).where(Booking.shop_id == shop.id, Booking.id == booking_uuid)
        )
        if already_exists is not None:
            continue

        service = services_by_name[item["service"]]
        stylist = stylists_by_name[item["stylist"]]
        customer = customers_by_email[item["customer_email"]]
        start_utc, end_utc = compute_shop_booking_window(
            base_local_date=base_local_date,
            day_offset=item["day_offset"],
            hour=item["hour"],
            minute=item["minute"],
            duration_minutes=service.duration_minutes,
            shop_timezone=shop_tz_name,
        )

        overlapping = await session.scalar(
            select(Booking.id).where(
                and_(
                    Booking.shop_id == shop.id,
                    Booking.stylist_id == stylist.id,
                    Booking.status.in_([BookingStatus.HOLD, BookingStatus.CONFIRMED]),
                    Booking.start_at_utc < end_utc,
                    Booking.end_at_utc > start_utc,
                )
            )
        )
        if overlapping is not None:
            continue

        promo = promos_by_code.get(item["promo_code"]) if item["promo_code"] else None
        session.add(
            Booking(
                id=booking_uuid,
                shop_id=shop.id,
                service_id=service.id,
                stylist_id=stylist.id,
                customer_name=customer.name,
                customer_email=customer.email,
                customer_phone=customer.phone,
                promo_id=promo.id if promo else None,
                discount_cents=item["discount_cents"],
                start_at_utc=start_utc,
                end_at_utc=end_utc,
                status=item["status"],
                appointment_status=item["appointment_status"],
            )
        )
        created += 1

    return created


async def _ensure_call_summaries(session: AsyncSession, shop: Shop) -> int:
    shop_tz = ZoneInfo(shop.timezone or DEMO_SHOP_TIMEZONE)
    base_local_date = datetime.now(shop_tz).date()
    created = 0

    for item in DEMO_CALL_SUMMARIES:
        existing = await session.scalar(
            select(CallSummary.id).where(
                CallSummary.shop_id == shop.id,
                CallSummary.call_sid == item["call_sid"],
            )
        )
        if existing is not None:
            continue

        global_sid = await session.scalar(
            select(CallSummary.id).where(CallSummary.call_sid == item["call_sid"])
        )
        if global_sid is not None:
            continue

        appt_date = (base_local_date + timedelta(days=item["day_offset"])).isoformat()
        session.add(
            CallSummary(
                shop_id=shop.id,
                call_sid=item["call_sid"],
                customer_name=item["customer_name"],
                customer_phone=item["customer_phone"],
                service=item["service"],
                stylist=item["stylist"],
                appointment_date=appt_date,
                appointment_time=item["time_str"],
                booking_status=item["booking_status"],
                key_notes=item["key_notes"],
                transcript=item["transcript"],
            )
        )
        created += 1

    return created


async def _ensure_owner_member(
    session: AsyncSession, shop: Shop, owner_user_id: str | None
) -> str | None:
    if not owner_user_id:
        return None
    cleaned = owner_user_id.strip()
    if not cleaned:
        return None

    member = await session.scalar(
        select(ShopMember).where(
            ShopMember.shop_id == shop.id,
            ShopMember.user_id == cleaned,
        )
    )
    if member is None:
        session.add(
            ShopMember(
                shop_id=shop.id,
                user_id=cleaned,
                role=ShopMemberRole.OWNER.value,
            )
        )
        return "created"
    if member.role != ShopMemberRole.OWNER.value:
        member.role = ShopMemberRole.OWNER.value
        return "upgraded"
    return "exists"


async def seed_demo_salon(
    *,
    database_url: str,
    owner_user_id: str | None = None,
    demo_pin: str = "1234",
) -> dict[str, Any]:
    """Seed the Atelier Hair Studio demo salon idempotently."""
    async_url, connect_args = prepare_async_database_url(database_url)
    engine = create_async_engine(async_url, connect_args=connect_args, pool_pre_ping=True)
    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    try:
        async with session_factory() as session:
            shop, shop_created = await _ensure_shop(session)
            phone_created = await _ensure_phone_number(session, shop)
            services_by_name, services_created = await _ensure_services(session, shop)
            stylists_by_name, stylists_created = await _ensure_stylists(
                session, shop, demo_pin=demo_pin
            )
            promos_by_code, promos_created = await _ensure_promos(session, shop)
            customers_by_email, profiles_created = await _ensure_customers(
                session, shop, stylists_by_name
            )
            bookings_created = await _ensure_bookings(
                session,
                shop,
                services_by_name,
                stylists_by_name,
                customers_by_email,
                promos_by_code,
            )
            call_summaries_created = await _ensure_call_summaries(session, shop)
            owner_status = await _ensure_owner_member(session, shop, owner_user_id)
            await session.commit()

            return {
                "shop_id": shop.id,
                "slug": shop.slug,
                "name": shop.name,
                "shop_created": shop_created,
                "phone_created": phone_created,
                "services_created": services_created,
                "stylists_created": stylists_created,
                "promos_created": promos_created,
                "customer_profiles_created": profiles_created,
                "bookings_created": bookings_created,
                "call_summaries_created": call_summaries_created,
                "owner_status": owner_status,
                "demo_pin": demo_pin,
            }
    finally:
        await engine.dispose()


async def _ensure_cab_shop(session: AsyncSession) -> tuple[Shop, bool]:
    existing = await session.scalar(select(Shop).where(Shop.slug == DEMO_CAB_SHOP_SLUG))
    if existing is not None:
        return existing, False

    shop = Shop(
        name=DEMO_CAB_SHOP_NAME,
        slug=DEMO_CAB_SHOP_SLUG,
        timezone=DEMO_CAB_SHOP_TIMEZONE,
        address=DEMO_CAB_SHOP_ADDRESS,
        category=DEMO_CAB_SHOP_CATEGORY,
        phone_number=DEMO_CAB_SHOP_PHONE,
        latitude=DEMO_CAB_LAT,
        longitude=DEMO_CAB_LON,
    )
    session.add(shop)
    await session.flush()
    return shop, True


async def _ensure_cab_owner_and_pricing(
    session: AsyncSession, shop: Shop
) -> tuple[CabOwner, int]:
    cab_owner = await session.scalar(select(CabOwner).where(CabOwner.shop_id == shop.id))
    if cab_owner is None:
        cab_owner = CabOwner(
            shop_id=shop.id,
            business_name=shop.name,
            email="dispatch@metro-cab.example.com",
            phone=DEMO_CAB_SHOP_PHONE,
            whatsapp_phone=DEMO_CAB_SHOP_PHONE,
            active=True,
        )
        session.add(cab_owner)
        await session.flush()

    rule_created = 0
    pricing_rule = await session.scalar(
        select(CabPricingRule).where(CabPricingRule.shop_id == shop.id)
    )
    if pricing_rule is None:
        session.add(
            CabPricingRule(
                shop_id=shop.id,
                cab_owner_id=cab_owner.id,
                per_mile_rate=Decimal("4.00"),
                rounding_step=Decimal("5.00"),
                minimum_fare=Decimal("15.00"),
                currency="USD",
                vehicle_multipliers={"SEDAN_4": 1.0, "SUV": 1.3, "VAN": 1.5},
                active=True,
            )
        )
        await session.flush()
        rule_created = 1

    return cab_owner, rule_created


async def _ensure_cab_drivers(
    session: AsyncSession, cab_owner: CabOwner
) -> tuple[dict[str, CabDriver], int]:
    result = await session.execute(
        select(CabDriver).where(CabDriver.cab_owner_id == cab_owner.id)
    )
    by_name: dict[str, CabDriver] = {d.name: d for d in result.scalars().all()}
    created = 0
    for item in DEMO_CAB_DRIVERS:
        if item["name"] in by_name:
            continue
        driver = CabDriver(
            cab_owner_id=cab_owner.id,
            name=item["name"],
            phone=item["phone"],
            whatsapp_phone=item["phone"],
            status=CabDriverStatus.ACTIVE,
        )
        session.add(driver)
        await session.flush()
        by_name[driver.name] = driver
        created += 1
    return by_name, created


async def _ensure_cab_bookings(
    session: AsyncSession, shop: Shop, drivers_by_name: dict[str, CabDriver]
) -> int:
    shop_tz = ZoneInfo(shop.timezone or DEMO_CAB_SHOP_TIMEZONE)
    base_local_date = datetime.now(shop_tz).date()
    created = 0
    for item in DEMO_CAB_BOOKINGS:
        booking_uuid = uuid.uuid5(uuid.NAMESPACE_URL, f"convo:demo:{shop.slug}:{item['key']}")
        exists = await session.scalar(
            select(CabBooking.id).where(CabBooking.shop_id == shop.id, CabBooking.id == booking_uuid)
        )
        if exists is not None:
            continue

        pickup_utc, _ = compute_shop_booking_window(
            base_local_date=base_local_date,
            day_offset=item["day_offset"],
            hour=item["hour"],
            minute=item["minute"],
            duration_minutes=item["duration_minutes"],
            shop_timezone=shop.timezone or DEMO_CAB_SHOP_TIMEZONE,
        )
        driver = drivers_by_name.get(item["driver_name"]) if item["driver_name"] else None
        mult = Decimal("1.3") if item["vehicle_type"] == CabVehicleType.SUV else Decimal("1.0")
        session.add(
            CabBooking(
                id=booking_uuid,
                shop_id=shop.id,
                channel=CabBookingChannel.WEB,
                pickup_text=item["pickup_text"],
                drop_text=item["drop_text"],
                pickup_time=pickup_utc,
                vehicle_type=item["vehicle_type"],
                passengers=2,
                luggage=2,
                customer_name=item["customer_name"],
                customer_email=item["customer_email"],
                customer_phone=item["customer_phone"],
                distance_miles=item["distance_miles"],
                duration_minutes=item["duration_minutes"],
                per_mile_rate_snapshot=Decimal("4.00"),
                rounding_step_snapshot=Decimal("5.00"),
                minimum_fare_snapshot=Decimal("15.00"),
                vehicle_multiplier_snapshot=mult,
                raw_price=item["raw_price"],
                final_price=item["final_price"],
                pricing_locked=(item["status"] == CabBookingStatus.CONFIRMED),
                status=item["status"],
                assigned_driver_id=driver.id if driver else None,
            )
        )
        created += 1
    return created


async def seed_demo_cab(
    *,
    database_url: str,
    owner_user_id: str | None = None,
) -> dict[str, Any]:
    """Seed the Metro City Cab demo shop (`metro-cab`) idempotently."""
    async_url, connect_args = prepare_async_database_url(database_url)
    engine = create_async_engine(async_url, connect_args=connect_args, pool_pre_ping=True)
    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    try:
        async with session_factory() as session:
            shop, shop_created = await _ensure_cab_shop(session)
            cab_owner, pricing_created = await _ensure_cab_owner_and_pricing(session, shop)
            drivers_by_name, drivers_created = await _ensure_cab_drivers(session, cab_owner)
            bookings_created = await _ensure_cab_bookings(session, shop, drivers_by_name)
            owner_status = await _ensure_owner_member(session, shop, owner_user_id)
            await session.commit()

            return {
                "shop_id": shop.id,
                "slug": shop.slug,
                "name": shop.name,
                "shop_created": shop_created,
                "pricing_created": pricing_created,
                "drivers_created": drivers_created,
                "bookings_created": bookings_created,
                "owner_status": owner_status,
            }
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Idempotently seed Atelier Hair Studio demo salon for portfolio deployment."
    )
    parser.add_argument(
        "--database-url",
        default=None,
        help="Target PostgreSQL / Neon connection URL (defaults to DATABASE_URL env/.env).",
    )
    parser.add_argument(
        "--owner-user-id",
        default=None,
        help="Optional Clerk user_id to grant OWNER role on atelier-studio.",
    )
    parser.add_argument(
        "--pin",
        default="1234",
        help="Demo employee PIN hashed with bcrypt for seeded stylists (default: 1234).",
    )
    parser.add_argument(
        "--seed-cab",
        action="store_true",
        help="Also seed the Metro City Cab demo shop (metro-cab) with pricing, drivers, and rides.",
    )
    args = parser.parse_args()

    db_url = _resolve_database_url(args.database_url)
    summary = asyncio.run(
        seed_demo_salon(
            database_url=db_url,
            owner_user_id=args.owner_user_id,
            demo_pin=args.pin,
        )
    )

    print(f"Demo salon ready: {summary['name']} (slug={summary['slug']}, id={summary['shop_id']})")
    print(
        "Created counts -> "
        f"shop={int(summary['shop_created'])}, "
        f"phone={int(summary['phone_created'])}, "
        f"services={summary['services_created']}, "
        f"stylists={summary['stylists_created']}, "
        f"promos={summary['promos_created']}, "
        f"profiles={summary['customer_profiles_created']}, "
        f"bookings={summary['bookings_created']}, "
        f"call_summaries={summary['call_summaries_created']}"
    )
    if summary["owner_status"]:
        print(f"Owner membership status: {summary['owner_status']}")
    print(f"Employee portal: /employee/{summary['slug']} (demo PIN: {summary['demo_pin']})")
    print(f"Owner dashboard: /s/{summary['slug']}/owner")

    if args.seed_cab:
        cab_summary = asyncio.run(
            seed_demo_cab(
                database_url=db_url,
                owner_user_id=args.owner_user_id,
            )
        )
        print(
            f"Demo cab ready: {cab_summary['name']} (slug={cab_summary['slug']}, id={cab_summary['shop_id']})"
        )
        print(
            "Cab counts -> "
            f"shop={int(cab_summary['shop_created'])}, "
            f"pricing={cab_summary['pricing_created']}, "
            f"drivers={cab_summary['drivers_created']}, "
            f"bookings={cab_summary['bookings_created']}"
        )
        print(f"Public cab booking: /s/{cab_summary['slug']}/cab")
        print(f"Cab owner dashboard: /s/{cab_summary['slug']}/owner/cab")


if __name__ == "__main__":
    main()
