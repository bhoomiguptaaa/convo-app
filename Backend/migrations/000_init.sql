-- ============================================================================
-- Migration 000: Initial Schema Baseline
-- Purpose: Idempotent baseline creating core PostgreSQL enum types,
--          schema_migrations, and the 15 base tables modeled in app/models.py
--          so migrations 001-015 can run cleanly against an empty database.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Core Enum Types
-- ----------------------------------------------------------------------------

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'bookingstatus') THEN
        CREATE TYPE bookingstatus AS ENUM ('HOLD', 'CONFIRMED', 'EXPIRED');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'appointmentstatus') THEN
        CREATE TYPE appointmentstatus AS ENUM (
            'SCHEDULED',
            'IN_PROGRESS',
            'RUNNING_LATE',
            'COMPLETED',
            'NO_SHOW'
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'timeoffrequeststatus') THEN
        CREATE TYPE timeoffrequeststatus AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
    END IF;
END $$;

-- Matches SQLAlchemy PgEnum(CallSummaryStatus) member names used by app/models.py
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'callsummarystatus') THEN
        CREATE TYPE callsummarystatus AS ENUM ('CONFIRMED', 'NOT_CONFIRMED', 'FOLLOW_UP');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'promotype') THEN
        CREATE TYPE promotype AS ENUM (
            'FIRST_USER_PROMO',
            'DAILY_PROMO',
            'SEASONAL_PROMO',
            'SERVICE_COMBO_PROMO'
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'promotriggerpoint') THEN
        CREATE TYPE promotriggerpoint AS ENUM (
            'AT_CHAT_START',
            'AFTER_EMAIL_CAPTURE',
            'AFTER_SERVICE_SELECTED',
            'AFTER_SLOT_SHOWN',
            'AFTER_HOLD_CREATED'
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'promodiscounttype') THEN
        CREATE TYPE promodiscounttype AS ENUM ('PERCENT', 'FIXED', 'FREE_ADDON', 'BUNDLE');
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 1. shops
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS shops (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    slug VARCHAR(100) NOT NULL,
    timezone VARCHAR(50) NOT NULL DEFAULT 'America/Phoenix',
    address TEXT,
    category VARCHAR(50),
    phone_number VARCHAR(20),
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_shops_slug UNIQUE (slug),
    CONSTRAINT uq_shops_phone_number UNIQUE (phone_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_shops_slug ON shops(slug);
CREATE INDEX IF NOT EXISTS ix_shops_latitude ON shops(latitude);
CREATE INDEX IF NOT EXISTS ix_shops_longitude ON shops(longitude);

-- ----------------------------------------------------------------------------
-- 2. services
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS services (
    id SERIAL PRIMARY KEY,
    shop_id INTEGER NOT NULL REFERENCES shops(id),
    name VARCHAR(255) NOT NULL,
    duration_minutes INTEGER NOT NULL,
    price_cents INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_service_shop_name UNIQUE (shop_id, name)
);

CREATE INDEX IF NOT EXISTS ix_services_shop_id ON services(shop_id);

-- ----------------------------------------------------------------------------
-- 3. stylists
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS stylists (
    id SERIAL PRIMARY KEY,
    shop_id INTEGER NOT NULL REFERENCES shops(id),
    name VARCHAR(255) NOT NULL,
    work_start TIME WITHOUT TIME ZONE NOT NULL,
    work_end TIME WITHOUT TIME ZONE NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    pin_hash VARCHAR(255),
    pin_set_at_utc TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_stylist_shop_name UNIQUE (shop_id, name)
);

CREATE INDEX IF NOT EXISTS ix_stylists_shop_id ON stylists(shop_id);

-- ----------------------------------------------------------------------------
-- 4. stylist_specialties
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS stylist_specialties (
    id SERIAL PRIMARY KEY,
    stylist_id INTEGER NOT NULL REFERENCES stylists(id),
    tag VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_stylist_specialty UNIQUE (stylist_id, tag)
);

CREATE INDEX IF NOT EXISTS ix_stylist_specialties_stylist_id
    ON stylist_specialties(stylist_id);

-- ----------------------------------------------------------------------------
-- 5. time_off_blocks
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS time_off_blocks (
    id SERIAL PRIMARY KEY,
    stylist_id INTEGER NOT NULL REFERENCES stylists(id),
    start_at_utc TIMESTAMPTZ NOT NULL,
    end_at_utc TIMESTAMPTZ NOT NULL,
    reason VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_time_off_blocks_stylist_id
    ON time_off_blocks(stylist_id);
CREATE INDEX IF NOT EXISTS ix_time_off_blocks_start_at_utc
    ON time_off_blocks(start_at_utc);
CREATE INDEX IF NOT EXISTS ix_time_off_blocks_end_at_utc
    ON time_off_blocks(end_at_utc);

-- ----------------------------------------------------------------------------
-- 6. time_off_requests
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS time_off_requests (
    id SERIAL PRIMARY KEY,
    stylist_id INTEGER NOT NULL REFERENCES stylists(id),
    start_at_utc TIMESTAMPTZ NOT NULL,
    end_at_utc TIMESTAMPTZ NOT NULL,
    reason TEXT,
    status timeoffrequeststatus NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at_utc TIMESTAMPTZ,
    reviewer VARCHAR(255)
);

CREATE INDEX IF NOT EXISTS ix_time_off_requests_stylist_id
    ON time_off_requests(stylist_id);

-- ----------------------------------------------------------------------------
-- 7. promos (must precede bookings because bookings.promo_id references promos)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS promos (
    id SERIAL PRIMARY KEY,
    shop_id INTEGER NOT NULL REFERENCES shops(id),
    type promotype NOT NULL,
    trigger_point promotriggerpoint NOT NULL,
    service_id INTEGER REFERENCES services(id),
    discount_type promodiscounttype NOT NULL,
    discount_value INTEGER,
    constraints_json JSON,
    custom_copy TEXT,
    start_at_utc TIMESTAMPTZ,
    end_at_utc TIMESTAMPTZ,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    priority INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_promos_shop_id ON promos(shop_id);
CREATE INDEX IF NOT EXISTS ix_promos_service_id ON promos(service_id);

-- ----------------------------------------------------------------------------
-- 8. promo_impressions
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS promo_impressions (
    id SERIAL PRIMARY KEY,
    promo_id INTEGER NOT NULL REFERENCES promos(id),
    shop_id INTEGER NOT NULL REFERENCES shops(id),
    identity_key VARCHAR(255) NOT NULL,
    day_bucket VARCHAR(10) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_promo_impression_daily UNIQUE (promo_id, shop_id, identity_key, day_bucket)
);

CREATE INDEX IF NOT EXISTS ix_promo_impressions_promo_id ON promo_impressions(promo_id);
CREATE INDEX IF NOT EXISTS ix_promo_impressions_shop_id ON promo_impressions(shop_id);
CREATE INDEX IF NOT EXISTS ix_promo_impressions_identity_key ON promo_impressions(identity_key);
CREATE INDEX IF NOT EXISTS ix_promo_impressions_day_bucket ON promo_impressions(day_bucket);

-- ----------------------------------------------------------------------------
-- 9. bookings
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id INTEGER NOT NULL REFERENCES shops(id),
    service_id INTEGER NOT NULL REFERENCES services(id),
    secondary_service_id INTEGER REFERENCES services(id),
    stylist_id INTEGER NOT NULL REFERENCES stylists(id),
    customer_name VARCHAR(255),
    customer_email VARCHAR(255),
    customer_phone VARCHAR(32),
    preferred_style_text TEXT,
    preferred_style_image_url TEXT,
    promo_id INTEGER REFERENCES promos(id),
    discount_cents INTEGER NOT NULL DEFAULT 0,
    start_at_utc TIMESTAMPTZ NOT NULL,
    end_at_utc TIMESTAMPTZ NOT NULL,
    status bookingstatus NOT NULL,
    hold_expires_at_utc TIMESTAMPTZ,
    sms_sent_at_utc TIMESTAMPTZ,
    appointment_status appointmentstatus NOT NULL DEFAULT 'SCHEDULED',
    appointment_status_updated_at_utc TIMESTAMPTZ,
    acknowledged_at_utc TIMESTAMPTZ,
    internal_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_booking_stylist_time_range UNIQUE (stylist_id, start_at_utc, end_at_utc)
);

CREATE INDEX IF NOT EXISTS ix_bookings_shop_id ON bookings(shop_id);
CREATE INDEX IF NOT EXISTS ix_bookings_service_id ON bookings(service_id);
CREATE INDEX IF NOT EXISTS ix_bookings_secondary_service_id ON bookings(secondary_service_id);
CREATE INDEX IF NOT EXISTS ix_bookings_stylist_id ON bookings(stylist_id);
CREATE INDEX IF NOT EXISTS ix_bookings_customer_email ON bookings(customer_email);
CREATE INDEX IF NOT EXISTS ix_bookings_customer_phone ON bookings(customer_phone);
CREATE INDEX IF NOT EXISTS ix_bookings_promo_id ON bookings(promo_id);
CREATE INDEX IF NOT EXISTS ix_bookings_start_at_utc ON bookings(start_at_utc);
CREATE INDEX IF NOT EXISTS ix_bookings_end_at_utc ON bookings(end_at_utc);

-- ----------------------------------------------------------------------------
-- 10. customers (email nullable to match ensure_identity_schema phone-only flow)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS customers (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255),
    phone VARCHAR(32),
    name VARCHAR(255),
    preferred_stylist_id INTEGER REFERENCES stylists(id),
    average_spend_cents INTEGER NOT NULL DEFAULT 0,
    no_show_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_customers_email ON customers(email);
CREATE UNIQUE INDEX IF NOT EXISTS ix_customers_phone ON customers(phone);

-- ----------------------------------------------------------------------------
-- 11. customer_booking_stats
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS customer_booking_stats (
    customer_id INTEGER PRIMARY KEY REFERENCES customers(id),
    total_bookings INTEGER NOT NULL DEFAULT 0,
    total_spend_cents INTEGER NOT NULL DEFAULT 0,
    last_booking_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 12. customer_stylist_preferences
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS customer_stylist_preferences (
    id SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    stylist_id INTEGER NOT NULL REFERENCES stylists(id),
    shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    booking_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_customer_stylist_preference UNIQUE (customer_id, stylist_id)
);

CREATE INDEX IF NOT EXISTS ix_customer_stylist_preferences_customer_id
    ON customer_stylist_preferences(customer_id);
CREATE INDEX IF NOT EXISTS ix_customer_stylist_preferences_stylist_id
    ON customer_stylist_preferences(stylist_id);
CREATE INDEX IF NOT EXISTS ix_customer_stylist_preferences_shop_id
    ON customer_stylist_preferences(shop_id);

-- ----------------------------------------------------------------------------
-- 13. customer_service_preferences
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS customer_service_preferences (
    id SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    service_id INTEGER NOT NULL REFERENCES services(id),
    shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    preferred_style_text TEXT,
    preferred_style_image_url TEXT,
    updated_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_customer_service_preference UNIQUE (customer_id, service_id)
);

CREATE INDEX IF NOT EXISTS ix_customer_service_preferences_customer_id
    ON customer_service_preferences(customer_id);
CREATE INDEX IF NOT EXISTS ix_customer_service_preferences_service_id
    ON customer_service_preferences(service_id);
CREATE INDEX IF NOT EXISTS ix_customer_service_preferences_shop_id
    ON customer_service_preferences(shop_id);

-- ----------------------------------------------------------------------------
-- 14. service_rules
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS service_rules (
    id SERIAL PRIMARY KEY,
    service_id INTEGER NOT NULL REFERENCES services(id),
    rule VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_service_rules_service_id
    ON service_rules(service_id);

-- ----------------------------------------------------------------------------
-- 15. call_summaries
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS call_summaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    call_sid VARCHAR(64) NOT NULL,
    customer_name VARCHAR(255),
    customer_phone VARCHAR(20) NOT NULL,
    service VARCHAR(255),
    stylist VARCHAR(255),
    appointment_date VARCHAR(20),
    appointment_time VARCHAR(20),
    booking_status callsummarystatus NOT NULL DEFAULT 'NOT_CONFIRMED',
    key_notes TEXT,
    transcript TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_call_summaries_call_sid
    ON call_summaries(call_sid);
CREATE INDEX IF NOT EXISTS ix_call_summaries_shop_id
    ON call_summaries(shop_id);
CREATE INDEX IF NOT EXISTS ix_call_summaries_created_at
    ON call_summaries(created_at DESC);

-- ----------------------------------------------------------------------------
-- Migration tracking
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(50) PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    description TEXT
);

INSERT INTO schema_migrations (version, description)
VALUES ('000_init', 'Initial schema baseline: core enums and 15 base tables')
ON CONFLICT (version) DO NOTHING;
