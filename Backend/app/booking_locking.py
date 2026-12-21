"""Shared row-level locking and overlap-conflict handling for salon bookings."""

from collections.abc import Callable
from datetime import datetime, timezone
import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Booking, BookingStatus, Stylist

BOOKING_OVERLAP_CONSTRAINT_NAME = "no_overlapping_active_bookings"
EXCLUSION_VIOLATION_SQLSTATE = "23P01"


async def lock_stylist_for_booking(
    session: AsyncSession,
    shop_id: int,
    stylist_id: int,
) -> int | None:
    """Acquire a transaction-scoped FOR UPDATE lock on the target stylist row."""
    stmt = (
        select(Stylist.id)
        .where(
            Stylist.id == stylist_id,
            Stylist.shop_id == shop_id,
        )
        .with_for_update()
    )
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


def is_booking_overlap_integrity_error(exc: BaseException) -> bool:
    """Return True if an IntegrityError stems from the booking exclusion constraint."""
    if not isinstance(exc, IntegrityError):
        return False

    seen: set[int] = set()
    queue: list[BaseException | None] = [exc, getattr(exc, "orig", None)]

    while queue:
        err = queue.pop(0)
        if err is None or id(err) in seen:
            continue
        seen.add(id(err))

        sqlstate = getattr(err, "sqlstate", None) or getattr(err, "pgcode", None)
        if sqlstate == EXCLUSION_VIOLATION_SQLSTATE:
            return True

        diag = getattr(err, "diag", None)
        constraint_name = getattr(err, "constraint_name", None) or (
            getattr(diag, "constraint_name", None) if diag is not None else None
        )
        if constraint_name == BOOKING_OVERLAP_CONSTRAINT_NAME:
            return True

        err_text = str(err).lower()
        if (
            BOOKING_OVERLAP_CONSTRAINT_NAME in err_text
            or "conflicting key value violates exclusion constraint" in err_text
        ):
            return True

        queue.append(getattr(err, "__cause__", None))
        queue.append(getattr(err, "orig", None))

    return False


def _ensure_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes as UTC for safe overlap comparisons."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


async def raise_for_slot_conflict(
    session: AsyncSession,
    *,
    shop_id: int,
    stylist_id: int,
    start_at_utc: datetime,
    end_at_utc: datetime,
    now_utc: datetime,
    exclude_booking_id: uuid.UUID | None = None,
    held_detail: str = "Slot is held by another user",
    booked_detail: str = "Slot already booked",
    on_conflict: Callable[[], None] | None = None,
) -> None:
    """Raise 409 on active overlapping bookings and expire stale overlapping holds."""
    start_cmp = _ensure_utc(start_at_utc)
    end_cmp = _ensure_utc(end_at_utc)
    now_cmp = _ensure_utc(now_utc)
    stmt = select(Booking).where(
        Booking.shop_id == shop_id,
        Booking.stylist_id == stylist_id,
        Booking.end_at_utc > start_cmp,
        Booking.start_at_utc < end_cmp,
        Booking.status.in_([BookingStatus.HOLD, BookingStatus.CONFIRMED]),
    )
    if exclude_booking_id is not None:
        stmt = stmt.where(Booking.id != exclude_booking_id)

    result = await session.execute(stmt)
    conflicts = result.scalars().all()

    expired_any = False
    for existing in conflicts:
        if existing.status == BookingStatus.HOLD:
            if existing.hold_expires_at_utc and _ensure_utc(existing.hold_expires_at_utc) > now_cmp:
                if on_conflict is not None:
                    on_conflict()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=held_detail,
                )
            # Mark stale holds EXPIRED so the partial GiST index does not block rebooking.
            existing.status = BookingStatus.EXPIRED
            expired_any = True
        elif _ensure_utc(existing.start_at_utc) < end_cmp and _ensure_utc(existing.end_at_utc) > start_cmp:
            if on_conflict is not None:
                on_conflict()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=booked_detail,
            )

    if expired_any:
        await session.flush()


async def commit_booking_or_raise_conflict(
    session: AsyncSession,
    *,
    conflict_detail: str = "Slot already booked or held",
    on_conflict: Callable[[], None] | None = None,
) -> None:
    """Commit booking changes, rolling back and raising 409 on overlap violations."""
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        if is_booking_overlap_integrity_error(exc):
            if on_conflict is not None:
                on_conflict()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=conflict_detail,
            ) from exc
        raise
