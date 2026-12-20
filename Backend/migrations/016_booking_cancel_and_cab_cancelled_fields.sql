-- ============================================================================
-- Migration 016: Add CANCELLED to bookingstatus enum & cab cancellation fields
-- Purpose: Align PostgreSQL schema with BookingStatus.CANCELLED and CabBooking
--          cancelled_at / cancelled_by columns.
-- ============================================================================

-- 1. Support cancelling salon bookings via BookingStatus.CANCELLED
ALTER TYPE bookingstatus ADD VALUE IF NOT EXISTS 'CANCELLED';

-- 2. Persist cab booking cancellation timestamp and actor identity
ALTER TABLE cab_bookings ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE cab_bookings ADD COLUMN IF NOT EXISTS cancelled_by VARCHAR(120);

-- Record migration
INSERT INTO schema_migrations (version, description)
VALUES (
    '016_booking_cancel_and_cab_cancelled_fields',
    'Add CANCELLED to bookingstatus enum and cancelled_at/cancelled_by columns to cab_bookings'
)
ON CONFLICT (version) DO NOTHING;
