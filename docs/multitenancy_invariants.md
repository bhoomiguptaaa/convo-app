# Multi-Tenancy Invariants

**Version:** 1.0  
**Last Updated:** 2026-12-21  
**Status:** Enforced (Application-level `ShopContext` scoping + CI static verification via `check_tenant_scoping.py --strict`)

---

## Overview

This document defines the **non-negotiable invariants** for multi-tenancy in Convo. All tenant-owned queries and endpoints enforce these rules across web, voice, WhatsApp, and ChatGPT channels.

Convo uses **Shared Database with Tenant Isolation by `shop_id`** (plus explicit Clerk Bearer JWT + `shop_members` RBAC on owner routes and `HS256` shop-bound employee JWTs).

---

## 1. Data Isolation Invariants

### INV-1: Every tenant-owned row MUST have `shop_id`

```
All tables containing tenant-specific data MUST include:
- shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE
- Index on shop_id (composite indexes preferred)
```

**Tenant-owned tables:**
- `services`
- `stylists`
- `bookings`
- `customers`
- `promos`
- `promo_impressions`
- `embedded_chunks`
- `call_transcripts` (future)
- `stylist_specialties`
- `preferred_styles`

**Exception:** The `shops` table itself is the tenant registry.

### INV-2: Every tenant-owned query MUST filter by `shop_id`

```sql
-- CORRECT
SELECT * FROM services WHERE shop_id = :shop_id AND ...

-- INCORRECT (NEVER DO THIS)
SELECT * FROM services WHERE name = :name  -- Missing shop_id!
```

**Enforcement:**
- Application-level: `ShopContext` injection and `WHERE shop_id = :shop_id` filters across repository and route functions
- CI-level: `scripts/check_tenant_scoping.py --strict` scans `Backend/app/` on every commit (`0 CRITICAL / 0 HIGH / 0 WARNING`)
- Database-level: Defense-in-depth foreign keys (`ON DELETE CASCADE`) and booking overlap constraints; PostgreSQL RLS (`set_db_tenant`) remains optional future hardening

### INV-3: Shop context MUST be resolved server-side from trusted inputs

**Trusted resolution sources (in order of preference):**

| Source | Use Case | Example |
|--------|----------|---------|
| URL slug | Web app routes | `/s/your-shop-name/chat` → shop_id=1 |
| Auth token claim | Authenticated APIs | JWT `shop_id` claim from owner login |
| Twilio `To` number | Voice calls | `+15550100100` → shop_id=1 via `phone_numbers` table |
| API key lookup | ChatGPT/external | API key → shop_id mapping |
| Subdomain | Scaffolded | `your-shop-name.example.com` → shop_id=1 |

**NEVER trust:**
- Client-provided `shop_id` in request body
- Query parameters like `?shop_id=1`
- Headers that can be spoofed (unless signed/verified)

### INV-4: Cross-tenant access is FORBIDDEN

```
A request with ShopContext(shop_id=1) MUST NOT:
- Read data from shop_id=2
- Write data to shop_id=2
- See that shop_id=2 exists (information leak)
```

**Exception:** Platform discovery endpoints (such as RouterGPT public search) which return only public shop metadata.

---

## 2. Frontend Invariants

### INV-5: Frontend MUST NOT hardcode shop identifiers

```typescript
// FORBIDDEN
const SHOP_ID = 1;

// REQUIRED
const shopSlug = useParams().slug;  // From URL /s/[slug]/...
```

### INV-6: Frontend routes MUST include shop context

**Target URL structure:**
```
/s/[slug]/chat      - Customer chat
/s/[slug]/book      - Public booking
/o/[slug]/dashboard - Owner dashboard
/o/[slug]/settings  - Owner settings
```

**Current (temporary):** Root routes (`/chat`, `/owner`) will continue working for shop_id=1 during migration.

---

## 3. Backend Invariants

### INV-7: ShopContext MUST be established before any tenant operation

```python
# Every endpoint that accesses tenant data:
async def endpoint(
    request: Request,
    ctx: ShopContext = Depends(get_shop_context),  # Resolved from URL/auth
    session: AsyncSession = Depends(get_session),
):
    # ctx.shop_id is now guaranteed
    services = await get_services(session, shop_id=ctx.shop_id)
```

### INV-8: AI prompts MUST inject shop profile dynamically

```python
# FORBIDDEN
prompt = "You are a booking assistant for Your Shop Name..."

# REQUIRED
shop = await get_shop(session, ctx.shop_id)
prompt = f"You are a booking assistant for {shop.name} in {shop.address}..."
```

**Shop profile includes:**
- `name` - Business name
- `timezone` - IANA timezone string
- `address` - Location string
- `phone` - Contact phone
- `working_hours_start/end` - Operating hours
- `working_days` - Days open (bitmask or list)
- `brand_voice` - Optional prompt customization

---

## 4. Voice/Twilio Invariants

### INV-9: Voice calls MUST resolve shop from `To` phone number

```python
# Twilio webhook provides: To=+15550100100
shop_id = await resolve_shop_from_phone(session, request.form["To"])
if not shop_id:
    # Return generic "number not configured" response
```

**Requires:** `phone_numbers` table mapping Twilio numbers to shops.

### INV-10: Call sessions MUST track shop context

```python
CALL_SESSIONS[call_sid] = {
    "shop_id": shop_id,  # REQUIRED - set at call start
    "stage": Stage.GET_IDENTITY,
    ...
}
```

---

## 5. RouterGPT Invariants

### INV-11: RouterGPT only routes; per-shop assistants execute

```
User: "Book me a haircut at the Phoenix location"
                ↓
         [RouterGPT]
    - Understands request
    - Searches shop registry
    - Returns: shop_slug="your-shop-name"
                ↓
         [Handoff to per-shop assistant]
    - ShopContext(shop_id=1) established
    - Booking flow executes with shop isolation
```

**RouterGPT MUST NOT:**
- Access tenant data directly
- Execute bookings
- See cross-tenant information

### INV-12: Shop search returns only public metadata

```python
# RouterGPT shop search returns:
{
    "slug": "your-shop-name",
    "name": "Your Shop Name",
    "city": "Tempe",
    "state": "AZ",
    "services_summary": "Haircuts, Beard Trims, ...",
}
# NOT internal IDs, prices, or customer data
```

---

## 6. Verification Checklist & Implementation Status

### Implemented Controls
- [x] `shops` table extended with `slug`, `timezone`, `address`, `category`, `phone_number`, `latitude`, `longitude`
- [x] `shop_phone_numbers` and `shop_api_keys` tables created (`SHA-256` API key hashing)
- [x] `ShopContext` dependency enforced on scoped and public booking routes (`routes_scoped.py`, `public_booking.py`)
- [x] Frontend storefronts routed under `/s/[slug]/...` with `ShopContext` isolation
- [x] AI chat, voice IVR (`To` number lookup), and WhatsApp resolve shop profile dynamically
- [x] Clerk Bearer JWT + `shop_members` RBAC (`OWNER` / `MANAGER` / `EMPLOYEE`) enforced on owner/onboarding APIs
- [x] Employee portal secured with `bcrypt` PIN hashing and signed `HS256` `shop_id`-bound JWTs
- [x] `audit_logs` records security-sensitive mutations and `scripts/check_tenant_scoping.py --strict` runs in CI
- [x] RouterGPT searches public shop metadata and delegates safely to `/s/{slug}/chat`
- [x] Concurrency (`SELECT ... FOR UPDATE` + Postgres `btree_gist` exclusion constraint) and isolation integration tests run in CI

### Optional Future Hardening
- [ ] PostgreSQL Row-Level Security (`SET LOCAL app.current_shop_id`) as database-layer defense-in-depth
- [ ] Third-party penetration testing
- [ ] Platform billing and super-admin console

---

## 7. PR Verification Checklist

Before any PR is merged, verify:

```markdown
- [ ] No new hardcoded shop_id values introduced
- [ ] All new queries include shop_id filter
- [ ] New endpoints establish ShopContext
- [ ] New AI prompts use dynamic shop profile
- [ ] `python3 -B scripts/check_tenant_scoping.py --strict` passes with 0 CRITICAL / 0 HIGH / 0 WARNING
- [ ] Tenant isolation unit and integration tests pass
```

---

## 8. Glossary

| Term | Definition |
|------|------------|
| **Tenant** | A shop/business using the Convo platform |
| **ShopContext** | Runtime object containing resolved `shop_id`, `slug`, and resolution `source` |
| **Resolution** | Process of determining `shop_id` from trusted input |
| **RLS** | Row-Level Security - database-level tenant isolation |
| **RouterGPT** | AI layer that routes users to correct shop assistant |
| **Slug** | URL-safe unique identifier for shop (e.g., `your-shop-name`) |
