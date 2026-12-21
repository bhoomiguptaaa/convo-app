-- ============================================================================
-- Migration 017: Prevent Double-Booking via btree_gist Exclusion Constraint
-- Purpose: Prevent overlapping active salon bookings (HOLD, CONFIRMED) for the
--          same (shop_id, stylist_id) at the PostgreSQL layer while allowing
--          back-to-back slots ('[)') and rebooking CANCELLED/EXPIRED slots.
-- ============================================================================

-- 1. Enable btree_gist so INTEGER equality (shop_id, stylist_id) can combine
--    with tstzrange overlap (&&) inside a GiST exclusion constraint.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 2. Drop legacy exact-range unique constraint that rejected rebooking after
--    CANCELLED or EXPIRED rows at identical start/end timestamps.
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS uq_booking_stylist_time_range;

-- 3. Ensure booking intervals are strictly positive before indexing tstzrange.
DO $$
BEGIN
    ALTER TABLE bookings
        ADD CONSTRAINT chk_booking_valid_time_range
        CHECK (end_at_utc > start_at_utc);
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 4. Prevent any two active bookings (HOLD or CONFIRMED) for the same
--    (shop_id, stylist_id) from overlapping. Half-open '[)' allows exact
--    back-to-back bookings (e.g., 10:00-10:30 and 10:30-11:00).
DO $$
BEGIN
    ALTER TABLE bookings
        ADD CONSTRAINT no_overlapping_active_bookings
        EXCLUDE USING gist (
            shop_id WITH =,
            stylist_id WITH =,
            tstzrange(start_at_utc, end_at_utc, '[)') WITH &&
        )
        WHERE (status IN ('HOLD', 'CONFIRMED'));
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Record migration
INSERT INTO schema_migrations (version, description)
VALUES (
    '017_prevent_double_booking',
    'Enable btree_gist and add no_overlapping_active_bookings GiST exclusion constraint'
)
ON CONFLICT (version) DO NOTHING;
