<div align="center">

# Convo

### The 24/7 AI front desk for local service businesses.

Multi-tenant AI booking receptionist unifying web chat, deterministic voice IVR, WhatsApp/SMS workflows, cab distance pricing, and owner RAG analytics inside isolated `shop_id` workspaces. Built with FastAPI, PostgreSQL 16 + `pgvector`, Next.js 16, and Clerk Core 3.

[![CI](https://github.com/bhoomiguptaaa/convo-app/actions/workflows/ci.yml/badge.svg)](https://github.com/bhoomiguptaaa/convo-app/actions/workflows/ci.yml)
[![Live App](https://img.shields.io/badge/live%20demo-Vercel-000000?logo=vercel)](https://convoapp-theta.vercel.app)
![Unit Coverage](https://img.shields.io/badge/unit%20coverage-44%25-blue)
[![Ruff](https://img.shields.io/badge/Ruff-0%20errors-D7FF64?logo=ruff&logoColor=000000)](https://docs.astral.sh/ruff/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![pgvector](https://img.shields.io/badge/pgvector-RAG-blueviolet)](https://github.com/pgvector/pgvector)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=next.js)](https://nextjs.org/)
[![Clerk Core 3](https://img.shields.io/badge/Auth-Clerk%20Core%203-6C47FF)](https://clerk.com/)

</div>

---

## Live Demo

- **Live App (Vercel):** [https://convoapp-theta.vercel.app](https://convoapp-theta.vercel.app)
- **Demo Salon AI Booking Chat:** [https://convoapp-theta.vercel.app/s/atelier-studio/chat](https://convoapp-theta.vercel.app/s/atelier-studio/chat)
- **Stylist Employee Portal (Demo PIN `1234`):** [https://convoapp-theta.vercel.app/employee/atelier-studio](https://convoapp-theta.vercel.app/employee/atelier-studio)
- **API Docs / Health (Render):** [https://convo-app-7z9e.onrender.com/docs](https://convo-app-7z9e.onrender.com/docs) · [`/health`](https://convo-app-7z9e.onrender.com/health)

> **Cold-start note:** The Render free-tier backend spins down after inactivity; the first request after idle takes ~30–50 seconds while the container wakes up.

---

## Product Walkthrough

<div align="center">

![Convo Platform Walkthrough](docs/media/demo.gif)

</div>

| Landing & Multi-Tenant Entry | AI Guest Booking Chat (`Atelier Hair Studio`) |
|---|---|
| ![Multi-Tenant Platform Entry](docs/media/01-landing.png) | ![AI Guest Booking Chat](docs/media/02-guest-chat.png) |

| Owner Dashboard & Voice Call Summaries | Live Revenue & Booking Analytics |
|---|---|
| ![Owner Dashboard & Voice Call Summaries](docs/media/04-owner-dashboard.png) | ![Revenue, Booking & No-Show Analytics](docs/media/05-owner-analytics.png) |

| Stylist PIN Portal (`Devon Brooks`) |
|---|
| ![Stylist PIN Portal](docs/media/03-employee-portal.png) |

---

## What Convo Does

Most local service businesses still answer the phone manually to take bookings—leading to missed calls, double-bookings, and scattered customer history. Convo replaces manual phone tag with one tenant-scoped platform across two verticals:

| Vertical | What Gets Booked | Pricing | Channels |
|---|---|---|---|
| **Salons / Barbershops** | Appointments by service, stylist, and half-open time slot | Static service price + promos | Web Chat, Voice (Twilio), WhatsApp, ChatGPT Plugin |
| **Cab Owners / Drivers** | Rides with pickup, drop-off, vehicle assignment | **Dynamic** by distance, time-of-day, demand | Web Booking, WhatsApp, Phone, Owner Dispatch |

```
                        ┌────────────────────────────────────┐
   Web Chat     ───►    │                                    │
   Phone (IVR)  ───►    │       Convo Backend (FastAPI)      │
   WhatsApp     ───►    │     ShopContext  → Booking State   │  ───► PostgreSQL 16 + pgvector
   ChatGPT API  ───►    │       (Async, Tenant-Scoped)       │
   Dashboard    ───►    │                                    │
                        └────────────────────────────────────┘
                                       │
                                       ▼
                            Twilio · OpenAI · Google Maps · Clerk · Resend
```

---

## Architecture Decisions & Trade-Offs

Detailed data invariants and customer scoping design live in [`docs/adr/adr_0001_customer_tenancy.md`](docs/adr/adr_0001_customer_tenancy.md) and [`docs/multitenancy_invariants.md`](docs/multitenancy_invariants.md). Five foundational choices shape the codebase:

1. **Shared-Schema Multi-Tenancy + CI Static Scoping Gate vs. Per-Tenant Databases / RLS**
   Every tenant request resolves to an immutable `ShopContext` dataclass, and all tenant queries filter by `shop_id` foreign keys enforced in CI via `python3 -B scripts/check_tenant_scoping.py --strict` (`0 CRITICAL / 0 HIGH / 0 WARNING`). Keeping a shared schema keeps migrations (`000`–`017`) and connection pooling simple while preserving PostgreSQL RLS (`set_db_tenant`) as an additive defense-in-depth layer.
2. **Database-Enforced Double-Booking Prevention vs. Application-Only Checks**
   App-level `SELECT ... FOR UPDATE` stylist row locking (`booking_locking.py`) is paired with a PostgreSQL `btree_gist` partial exclusion constraint (`no_overlapping_active_bookings` on half-open `tstzrange(..., '[)')` for `HOLD`/`CONFIRMED` rows in [`017_prevent_double_booking.sql`](Backend/migrations/017_prevent_double_booking.sql)). Concurrent overlapping writes fail atomically with SQLSTATE `23P01` mapped to `409 Conflict`, proven by `5`-way `asyncio.gather` Postgres concurrency tests while permitting exact back-to-back slots and rebooking `CANCELLED`/`EXPIRED` times.
3. **Same-Origin Next.js BFF Proxy (`/api/backend`) vs. Direct Browser-to-Render Calls**
   Browser traffic routes through [`frontend/src/app/api/backend/[...path]/route.ts`](frontend/src/app/api/backend/%5B...path%5D/route.ts), keeping `BACKEND_URL` server-side, accommodating Render cold starts (`55s` upstream timeout, stripped hop-by-hop/`content-encoding` headers), and avoiding cross-origin preflight friction while FastAPI still enforces explicit `ALLOWED_ORIGINS`.
4. **Dual Auth: Clerk Core 3 RS256 JWKS Cache + Stylist PIN HS256 JWT**
   Owner routes validate `@clerk/nextjs` v7 (Core 3) Bearer tokens in [`clerk_auth.py`](Backend/app/clerk_auth.py) against a `threading.Lock` single-flight JWKS cache (`3600s` monotonic TTL, `30s` `kid`-miss rotation cooldown) plus `shop_members` RBAC (`OWNER`/`MANAGER`). Stylists sign in per shop via salted `bcrypt`-hashed PINs ([`employee_auth.py`](Backend/app/employee_auth.py)) issuing `shop_id`-bound `HS256` tokens.
5. **Feature-Flagged `pgvector` RAG (`ENABLE_EMBEDDINGS=false` Default) & Neon `asyncpg` Normalization**
   Owner Q&A ([`rag.py`](Backend/app/rag.py), [`rag_enhanced.py`](Backend/app/rag_enhanced.py), [`vector_search.py`](Backend/app/vector_search.py)) degrades cleanly to SQL-backed lookups when `ENABLE_EMBEDDINGS=false`, keeping CI deterministic with zero external vector-store lock-in. Meanwhile, `prepare_async_database_url()` in [`Backend/app/core/db.py`](Backend/app/core/db.py) converts `postgres://`/`postgresql://` `?sslmode=require` URLs into `asyncpg`-compatible `connect_args={"ssl": "require"}`.

---

## Voice IVR & AI Stack Highlights

- **Deterministic Voice IVR (`voice.py`):** 7-stage TwiML state machine (`GET_IDENTITY → GET_SERVICE → GET_DATE → GET_TIME_AND_STYLIST → HOLD_SLOT → CONFIRM → DONE`) using regex speech parsing and gender-aware `fuzzy_match_service()`—**zero LLM calls per phone turn** for predictable telephony latency.
- **Post-Call Summaries (`call_summary.py`):** Fire-and-forget `asyncio.create_task()` invokes `gpt-4o-mini` after hangup so TwiML responses never block while populating owner call logs.
- **N+1 Query Elimination:** Batched `IN (...)` and `OUTERJOIN` lookups across availability and schedule paths, regression-guarded for `O(1)` query counts in [`test_phase7_performance.py`](Backend/tests/test_phase7_performance.py).
- **Fail-Closed Edge Security:** Twilio HMAC `RequestValidator` enabled by default on telephony/WhatsApp webhooks, mandatory `X-API-Key` enforcement on public Custom GPT endpoints, chunk-bounded image uploads, and HTML-escaped Resend templates with CRLF protection.

---

## Tech Stack & Scale Signals

### Backend & Infrastructure

| Dimension | Verified Metric / Technology |
|---|---|
| Framework & Runtime | FastAPI `0.115.6` · Uvicorn · Python `3.12` · `asyncpg` `0.29.0` · SQLAlchemy `2.0` async |
| Codebase Footprint | **`44`** Python modules (`47` incl. `__init__.py`), **`~28k` LOC** (`27,966` non-`__init__` lines under `Backend/app/`), **`129`** unique `(path, method)` routes (`0` duplicates) |
| Database & Migrations | PostgreSQL `16` + `pgvector` `0.3.6` + `btree_gist` · **`18`** raw SQL migrations (`000`–`017`) · **`28`** tables |
| Frontend & Auth | Next.js `16.1.1` (App Router + `proxy.ts`) · React `19` · TypeScript `5` · Tailwind CSS v4 · `@clerk/nextjs` **v7 (Core 3)** (`^7.15.3`) |
| Frontend Modules | **`16`** App Router pages · **`19`** React components · **`9`** custom owner hooks |
| Testing & QA | **`17`** `test_*.py` suites: **`228`** DB-free unit tests (`44%` statement coverage via `pytest-cov`) + **`55`** PostgreSQL integration/concurrency tests |
| CI Pipeline (`.github/workflows/ci.yml`) | **`4`** GitHub Actions jobs: `ruff check` (`0` errors), `check_tenant_scoping.py --strict`, `pytest --cov=app`, Postgres `000`–`017` migration + integration suite, frontend `tsc` + `eslint --max-warnings=0` + `next build`, and `docker compose build` |
| External Integrations | OpenAI (`gpt-4o-mini`, `text-embedding-3-small`), Twilio (Voice/SMS/WhatsApp), Google Maps, Clerk, Resend |

### Repository Layout

```
convo-app/
├── Backend/
│   ├── app/                       ← 44 Python modules (27,966 LOC; 129 unique (path,method) routes)
│   │   ├── main.py                ← Core API, webhooks, voice hooks, health
│   │   ├── routes_scoped.py       ← Tenant-scoped /s/{slug}/... routes (incl. cab & employee)
│   │   ├── public_booking.py      ← Custom GPT Action endpoints (/s/{slug}/public/...)
│   │   ├── router_gpt.py          ← RouterGPT discovery, geo search & handoff
│   │   ├── booking_locking.py     ← Stylist FOR UPDATE locks & SQLSTATE 23P01 409 handling
│   │   ├── clerk_auth.py          ← Clerk Core 3 RS256 verification & monotonic TTL JWKS cache
│   │   ├── employee_auth.py       ← Salted bcrypt PIN hashing & HS256 employee JWTs
│   │   └── tenancy/               ← ShopContext & 5 resolution strategies
│   ├── migrations/                ← 18 SQL migrations (000_init.sql–017_prevent_double_booking.sql)
│   └── tests/                     ← 17 test_*.py suites (228 unit + 55 DB integration tests)
├── frontend/
│   └── src/
│       ├── app/                   ← 16 Next.js 16 App Router pages (incl. /api/backend proxy)
│       ├── components/            ← 19 React UI components
│       ├── hooks/                 ← 9 owner dashboard hooks
│       └── proxy.ts               ← Next.js 16 + Clerk Core 3 route protection
├── docs/
│   ├── adr/                       ← Architecture Decision Records
│   └── media/                     ← Product walkthrough GIF & screenshots
└── scripts/
    └── check_tenant_scoping.py    ← Static AST tenant-scoping gate
```

---

## Quick Start

### Option A: One-Command Docker Compose (Recommended)

**Prerequisites:** Docker and Docker Compose.

```bash
# Optional for local boot (required for OpenAI, Clerk auth, Twilio, Resend, or Google Maps)
cp Backend/.env.example Backend/.env
cp frontend/.env.example frontend/.env.local

# Start PostgreSQL 16 + pgvector (runs migrations 000–017), FastAPI backend, and Next.js frontend
docker compose up --build
```

- **Frontend:** `http://localhost:3000` (runs Next.js in dev mode using Clerk Keyless Mode when Clerk keys are blank)
- **Backend API & Docs:** `http://localhost:8000` (`/health`, `/docs`)
- **Database:** `pgvector/pgvector:pg16` exposed on `localhost:55432`, automatically initialized with `Backend/migrations/000_init.sql`–`017_prevent_double_booking.sql`

> **Production frontend build:** `frontend/Dockerfile` includes a `builder`/`runner` target (`target: runner`) for `next build` + `next start`, which requires `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` at build time and runtime Clerk keys (`CLERK_SECRET_KEY`).

### Option B: Manual Local Development

**Prerequisites:** Python 3.12+, Node.js 20+, and PostgreSQL 16 with `pgvector` (or `docker compose up -d db`).

#### Backend

```bash
# Start local Postgres 16 + pgvector from the repo root
docker compose up -d db

cd Backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# Run dev server (fresh databases also auto-create core tables and seed initial data on startup)
uvicorn app.main:app --reload --port 8000
```

> **Database migrations:** The `db` service auto-applies `Backend/migrations/000_init.sql`–`017_prevent_double_booking.sql` on first boot. For external PostgreSQL instances, apply the 18 SQL files via `psql` (`for f in migrations/*.sql; do psql "$DATABASE_URL" -f "$f"; done`).

#### Frontend

```bash
cd frontend
npm install
npm run dev
# → http://localhost:3000
```

### Environment Variables

Copying `Backend/.env.example` → `Backend/.env` and `frontend/.env.example` → `frontend/.env.local` is optional for initial local boot with Docker Compose (`env_file` entries have `required: false`) and required when enabling external integrations:
`OPENAI_API_KEY`, `DATABASE_URL`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `CLERK_SECRET_KEY`, `CLERK_FRONTEND_API`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `GOOGLE_MAPS_API_KEY`, `RESEND_API_KEY`.

---

## Status

**Deployed & Active.** Both the FastAPI/PostgreSQL backend ([Render](https://convo-app-7z9e.onrender.com/docs) + Neon) and Next.js 16 frontend ([Vercel](https://convoapp-theta.vercel.app)) are live with automated GitHub Actions verification across static analysis, multi-tenancy scoping, double-booking concurrency, and frontend builds.

---

## About the Author

**Bhoomi Gupta** — Computer Science Engineer (AI & ML).

- GitHub: [https://github.com/bhoomiguptaaa](https://github.com/bhoomiguptaaa)

---

## License

Proprietary — All rights reserved.

The architecture, design decisions, and engineering patterns are publicly documented here for portfolio and educational reference. Production code, business logic, and brand assets are not licensed for reuse.

---

<div align="center">

*The phone shouldn't be a job. Let an AI take the calls.*

</div>
