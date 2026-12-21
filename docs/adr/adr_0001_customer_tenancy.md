# ADR-0001: Customer Tenancy Model

**Status:** Accepted & Implemented  
**Date:** 2026-01-21  
**Decision Makers:** Engineering  
**Context:** Multi-Tenancy Database Foundation

---

## Context

As we prepare the database for multi-tenancy, we must decide how to model customers across shops. This is a critical decision because:

1. Customers book appointments and have preferences (stylist, service)
2. Customer history/stats are used for personalization
3. The same person (email/phone) could book at multiple shops
4. Current model has **no shop_id** on `customers` table

### Current State Analysis

The existing `Customer` model:
```python
class Customer(Base):
    __tablename__ = "customers"
    
    id: int (PK)
    email: str (UNIQUE, indexed)  # Global uniqueness!
    phone: str | None (indexed)
    name: str | None
    preferred_stylist_id: FK -> stylists.id  # Cross-shop risk
    average_spend_cents: int
    no_show_count: int
    created_at, updated_at
```

Related tables:
- `customer_booking_stats`: customer_id (PK) - aggregated stats, no shop_id
- `customer_stylist_preferences`: customer_id + stylist_id - booking counts per stylist
- `customer_service_preferences`: customer_id + service_id - style preferences

### Key Observations

1. **Email is globally unique** - `unique=True` constraint on `customers.email`
2. **No shop_id anywhere** in customer-related tables
3. **preferred_stylist_id** references a stylist, but stylists are shop-scoped
4. **customer_memory.py** lookups by email/phone are global (no shop filter)
5. **Bookings** have customer info denormalized (customer_name, customer_email, customer_phone)

---

## Decision

### Chosen: **Option B - Global Customers + Shop Profiles**

We adopted a **hybrid model**:

1. **`customers` table stays global** - email remains unique across all shops
2. **`customer_shop_profiles` table** - stores per-shop preferences, visit counts, spend, and no-show metrics
3. **`customer_booking_stats` retained temporarily** for backward compatibility with older single-shop readers until fully retired

### Rationale

| Factor | Option A (Per-Shop) | Option B (Global + Profiles) ✓ |
|--------|---------------------|--------------------------------|
| Email uniqueness | Break unique constraint or allow dups | Keep natural identity |
| Cross-shop repeat customer | Treated as different person | Recognized, shop-specific prefs |
| Migration effort | Add shop_id to customers, massive backfill | Add new profile table, gradual migration |
| Future "login once, book anywhere" | Impossible | Straightforward |
| Code changes | Moderate (add shop filter everywhere) | Lower (new table, existing code works) |

**Why Global Customers?**

1. **Natural identity** - A person's email/phone is globally unique in reality
2. **Cross-shop recognition** - If Convo expands, same user can book at multiple shops
3. **Minimal disruption** - Current code that finds customers by email/phone still works
4. **Future-proof** - Enables "Convo account" where users see all their bookings

---

## Implementation Stages

### 1. Schema Foundation

- Added `customer_shop_profiles` with:
  - `customer_id` FK and `shop_id` FK
  - Shop-scoped `preferred_stylist_id`, `total_bookings`, `total_spend_cents`, `last_booking_at`, and `no_show_count`
  - Unique constraint on `(customer_id, shop_id)`
- Kept `customers` global without adding `shop_id`
- Kept legacy `customer_booking_stats` intact during rollout and backfilled `customer_shop_profiles` for existing tenants

### 2. Service & Memory Integration

- Updated `customer_memory.py` to read and update shop-scoped `customer_shop_profiles` when `shop_id` is passed
- Scoped `chat.py`, `voice.py`, and booking confirmation flows by resolved `ShopContext`

### 3. Legacy Cleanup (Deferred)

- Drop `customer_booking_stats` once all legacy callers are removed
- Retire redundant global stat/preference columns (`preferred_stylist_id`, `average_spend_cents`, `no_show_count`) from `customers`

---

## Schema Design

### New Table: `customer_shop_profiles`

```sql
CREATE TABLE customer_shop_profiles (
    id SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    
    -- Moved from customers table (shop-specific)
    preferred_stylist_id INTEGER REFERENCES stylists(id) ON DELETE SET NULL,
    
    -- Moved from customer_booking_stats (shop-specific)
    total_bookings INTEGER NOT NULL DEFAULT 0,
    total_spend_cents INTEGER NOT NULL DEFAULT 0,
    last_booking_at TIMESTAMPTZ,
    no_show_count INTEGER NOT NULL DEFAULT 0,
    
    -- Timestamps
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    CONSTRAINT uq_customer_shop_profile UNIQUE (customer_id, shop_id)
);

CREATE INDEX idx_customer_shop_profiles_shop ON customer_shop_profiles(shop_id);
CREATE INDEX idx_customer_shop_profiles_customer ON customer_shop_profiles(customer_id);
```

### Migration Strategy

```sql
-- Step 1: Create table (`002_phase1_multitenancy.sql`)
-- Step 2: Backfill for existing shop_id=1
INSERT INTO customer_shop_profiles (customer_id, shop_id, preferred_stylist_id, 
    total_bookings, total_spend_cents, last_booking_at, no_show_count)
SELECT 
    c.id,
    1 AS shop_id,
    c.preferred_stylist_id,
    COALESCE(s.total_bookings, 0),
    COALESCE(s.total_spend_cents, 0),
    s.last_booking_at,
    c.no_show_count
FROM customers c
LEFT JOIN customer_booking_stats s ON s.customer_id = c.id
ON CONFLICT (customer_id, shop_id) DO NOTHING;
```

---

## Impacts

### Tables Modeled
- `customers` - Global identity record (email/phone)
- `customer_shop_profiles` - Active per-shop stats and preferences
- `customer_booking_stats` - Deprecated legacy global stats table (pending future drop)
- `customer_stylist_preferences` - Per-shop (`shop_id` + `stylist_id` FK)
- `customer_service_preferences` - Per-shop (`shop_id` + `service_id` FK)

### Integrated Code Paths
- `customer_memory.py` - Reads and writes `customer_shop_profiles` per `shop_id`
- `chat.py` / `routes_scoped.py` - Uses shop-scoped customer context
- `voice.py` - Uses shop-scoped customer context
- Booking confirmation flows - Updates shop-specific customer profile metrics

---

## Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Orphaned profile rows | ON DELETE CASCADE on both FKs |
| Preferred stylist cross-shop | FK to stylists validates shop match at insert |
| Duplicate stats during transition | Both tables updated until legacy `customer_booking_stats` is retired |
| Query performance | Indexes on (shop_id), (customer_id), unique on (customer_id, shop_id) |

---

## Alternatives Considered

### Option A: Per-Shop Customers (Rejected)

Add `shop_id` to `customers` table, make email unique per shop.

**Pros:**
- Simpler model conceptually
- All customer data isolated per shop

**Cons:**
- Breaks current unique constraint on email
- Same person is different customer at each shop (bad UX long-term)
- Requires massive code changes to add shop_id filter everywhere
- No path to "Convo account" feature

### Option C: Fully Normalize Everything (Rejected)

Create separate tables for every shop-specific attribute.

**Pros:**
- Maximum flexibility

**Cons:**
- Over-engineering for current scale
- Many joins for simple queries
- Excessive join overhead for basic schema operations

---

## Decision Outcome

**Accept Option B (Global Customers + Shop Profiles)**

This gives us:
1. ✅ Clean tenant isolation for shop-specific data
2. ✅ Minimal disruption to existing code paths
3. ✅ Future-proof for cross-shop customer recognition
4. Incremental rollout: added table cleanly before migrating code paths and deferring breaking column drops

---

*Last Updated: 2026-12-21*
