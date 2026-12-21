<div align="center">

# Convo

### The 24/7 AI front desk for local service businesses.

**One AI receptionist. Five channels. Two verticals. Zero phone tag.**

Chat · Voice · WhatsApp · ChatGPT Plugin · Owner Dashboard

[![CI](https://github.com/bhoomiguptaaa/convo-app/actions/workflows/ci.yml/badge.svg)](https://github.com/bhoomiguptaaa/convo-app/actions/workflows/ci.yml)
![Unit Coverage](https://img.shields.io/badge/unit%20coverage-44%25-blue)
[![Ruff](https://img.shields.io/badge/Ruff-0%20errors-D7FF64?logo=ruff&logoColor=000000)](https://docs.astral.sh/ruff/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![pgvector](https://img.shields.io/badge/pgvector-RAG-blueviolet)](https://github.com/pgvector/pgvector)
[![OpenAI](https://img.shields.io/badge/OpenAI-gpt--4o--mini-412991?logo=openai&logoColor=white)](https://openai.com/)
[![Twilio](https://img.shields.io/badge/Twilio-Voice%2BSMS%2BWhatsApp-F22F46?logo=twilio&logoColor=white)](https://www.twilio.com/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=next.js)](https://nextjs.org/)
[![Clerk](https://img.shields.io/badge/Auth-Clerk-6C47FF)](https://clerk.com/)
[![Status](https://img.shields.io/badge/status-active%20build-success)]()

</div>

---

## What Convo Is

Most local service businesses still answer the phone to take bookings. The result: missed calls, no-shows, double-bookings, and a front-desk job nobody wants.

Convo is the AI receptionist that replaces it. Customers reach the business through whatever channel they prefer — a text, a phone call, a WhatsApp message, even a ChatGPT search — and Convo books them in. The same tenant context. The same calendar. The same booking state.

The owner gets a dashboard with every conversation transcribed, every booking logged, every customer remembered.

> *Not a chatbot. A front desk that happens to be made of language models.*

---

## Two Verticals, One Engine

Convo is built around a **shared multi-tenant platform** with vertical-specific data models layered on top:

| Vertical | What gets booked | Pricing | Channels |
|---|---|---|---|
| 💇 **Salons / Barbershops** | Appointments by service + stylist + slot | Static service price + tip | Chat, Voice (Twilio), WhatsApp, ChatGPT Plugin, Web |
| 🚖 **Cab Owners / Drivers** | Rides with pickup, drop-off, vehicle assignment | **Dynamic** by distance, time-of-day, demand | Web, WhatsApp, Phone, ChatGPT Plugin |

This isn't two apps glued together — it's one tenant-resolved engine with distinct data tables, pricing logic, and booking flows per vertical.

---

## The Five Channels — All Land in the Same Booking State

```
                        ┌────────────────────────────────────┐
   💬 Web Chat   ───►   │                                    │
   📞 Phone     ───►   │       Convo Backend (FastAPI)      │
   📱 WhatsApp  ───►   │     ShopContext  → Booking State   │  ───► PostgreSQL 16 + pgvector
   🤖 ChatGPT   ───►   │       (Async, Tenant-Scoped)       │
   🌐 Dashboard ───►   │                                    │
                        └────────────────────────────────────┘
                                       │
                                       ▼
                            Twilio · OpenAI · Google Maps · Clerk · Resend
```

A customer who starts in WhatsApp, calls back later, and confirms via ChatGPT will land on the **same booking** — Convo resolves identity by phone, email, and shop scope.

---

## AI / LLM Stack

| Workflow | Module | Model | What it does |
|---|---|---|---|
| **Customer chat** | `chat.py` | gpt-4o-mini | Structured action dispatch: service selection, slot holding, booking confirmation, promo injection, style preference capture |
| **Owner chat** | `owner_chat.py` + `owner_actions.py` | gpt-4o-mini | Natural-language management — create/edit services, modify schedules, manage promos, lookup customers |
| **Call summarization** | `call_summary.py` | gpt-4o-mini | Fire-and-forget post-call task → structured JSON (customer, service, stylist, time, notes) → `call_summaries` table |
| **RAG / semantic search** | `rag.py`, `rag_enhanced.py`, `vector_search.py` | text-embedding-3-small | pgvector store, recency + relevance ranking, hallucination detection, source attribution |
| **ChatGPT Plugin / Custom GPT** | `public_booking.py` | gpt-4o-mini via OpenAPI | Full OpenAPI spec (`openapi_chatgpt.yaml`) exposes booking as GPT function-calling tools |
| **RouterGPT discovery layer** | `router_gpt.py` | gpt-4o-mini + geo | Global ChatGPT entry — fuzzy business search, geo-proximity ranking, shop handoff/delegation, analytics |

**Embeddings:** 1,536-dim vectors stored in Postgres via `pgvector 0.3.6` — no separate vector DB. Owners can semantically query "did anyone complain about hair color last week?" against months of call transcripts.

---

## The Voice Agent — A Deliberate Engineering Bet

**Architecture:** Deterministic state machine. **Zero LLM calls per turn.**

```
GET_IDENTITY  →  GET_SERVICE  →  GET_DATE  →  GET_TIME_AND_STYLIST  →  HOLD_SLOT  →  CONFIRM  →  DONE
```

This is a defensible choice, not a default. Most "AI phone agent" demos call GPT every conversation turn — they're slow, expensive, and unreliable for telephony. Convo's voice IVR runs on Twilio TwiML + Amazon Polly (Joanna) and uses:

- **Regex-based speech extraction** for phone numbers (spoken digits), names (filler-word filtering), dates (today/tomorrow/day-of-week/explicit), times (morning/afternoon/evening/clock)
- **`fuzzy_match_service()`** with strict gender-aware rules ("haircut" matches both Men's and Women's services — `SequenceMatcher` alone fails here, so a keyword-priority override layer was added)
- **`fuzzy_match_stylist()`** — same approach for staff matching
- **In-memory `CALL_SESSIONS` dict** keyed by Twilio CallSid, 30-min TTL — trades stateless-restart safety for zero-latency reads during active calls (correct trade for short-lived phone sessions)
- **Twilio `RequestValidator` signature check** enabled by default (fail-closed) on every Twilio webhook
- **Shop resolution** by incoming Twilio "To" number → `shop_phone_numbers` table → tenant context
- **Post-call:** transcript collected per-turn → `asyncio.create_task()` fires GPT summarization after hangup so TwiML response is never blocked

**LLM only fires once per call** — for the summary, *after* hangup. That's the single most important architectural decision in the system.

---

## Multi-Tenancy — Five Shop Resolution Strategies

Every request resolves to a single `ShopContext` dataclass (frozen / immutable) injected as a FastAPI dependency:

| Strategy | Use case |
|---|---|
| URL slug `/s/{slug}/` | Web dashboard, scoped API routes |
| Twilio "To" phone number | Inbound voice + SMS + WhatsApp |
| SHA-256 API key hash | Server-to-server, ChatGPT Plugin |
| Clerk JWT `org_id` | Owner/manager portal |
| Subdomain | Scaffolded for future white-label |

**No PostgreSQL RLS.** Instead, every query in the scoped router (`routes_scoped.py`) is enforced to include `WHERE shop_id = ?` from context. Trade: less defense-in-depth, but much simpler reasoning and faster query plans.

**Cross-tenant model:** the `customers` table is global (by email/phone), but `customer_shop_profiles` and `customer_stylist_preferences` isolate per-shop behavior — customers can exist across multiple shops without bleeding preferences.

**RBAC & Security Posture:** `shop_members` table with `OWNER` / `MANAGER` / `EMPLOYEE` roles:
- **Clerk Bearer JWT + RBAC** strictly enforced across `/s/{slug}/owner/*`, `/s/{slug}/stylists/*/pin*`, `POST /shops`, and `GET /users/{user_id}/shops` (zero legacy `X-User-Id` plumbing; legacy unauthenticated `/owner/*` and root PIN routes removed)
- **Employee portal auth:** salted `bcrypt` PIN hashing (`employee_auth.py`) + `HS256` signed JWTs bound to `shop_id` (with transparent SHA-256 upgrade on login)
- **Fail-closed gates:** Twilio HMAC signature verification enabled by default, mandatory `X-API-Key` header verification on public booking routes, rate-limited (`<= 5 MB` chunk-bounded, magic-byte-validated) style-image uploads, and HTML-escaped email templates with CRLF header protection

**Audit & Static Verification:** `audit_logs` table records actor, action, target, and JSON metadata for every significant mutation. Both `ruff check --config Backend/pyproject.toml` (`0` errors across `Backend/app`, `Backend/tests`, and `scripts`) and `python3 -B scripts/check_tenant_scoping.py --strict` (`0 CRITICAL / 0 HIGH / 0 WARNING`) pass in CI, `pytest --cov=app` verifies unit coverage (`44%` overall across `app/`), and Next.js 16 route protection runs via `frontend/src/proxy.ts` with `0` TypeScript errors and `0` ESLint errors/warnings (`npm run lint -- --max-warnings=0`).

### Concurrency, Performance & Auth Caching

- **Double-booking prevention:** `SELECT ... FOR UPDATE` stylist row locking (`booking_locking.py`) paired with a Postgres `btree_gist` partial exclusion constraint (`017_prevent_double_booking.sql`, `no_overlapping_active_bookings` on half-open `tstzrange(..., '[)')` for `HOLD`/`CONFIRMED`) maps SQLSTATE `23P01` cleanly to `409 Conflict` and is proven by `5`-way concurrent `asyncio.gather` Postgres tests in CI.
- **N+1 query elimination:** Batched `IN (...)` queries and `OUTERJOIN` lookups replace per-row loops across availability and booking lookup/schedule paths (`61 → 1`, `22 → 4`, `25 → 5`, `21 → 1` DB round-trips), enforced by `O(1)` query-count regression tests in `test_phase7_performance.py`.
- **Resilient JWKS caching:** `clerk_auth.py` caches Clerk public keys using a monotonic TTL (`3600s` default) with `threading.Lock` single-flight refreshes and cooldown-gated `kid`-miss rotation (`30s` default), isolating malformed payloads and upstream errors from poisoning cached keys.

---

## Engineering Judgment Calls (the interesting stuff)

These are the design decisions that separate Convo from a generic "AI chatbot" project:

| Decision | Why it matters |
|---|---|
| **Deterministic voice IVR over LLM** | Eliminates latency, reduces cost, improves reliability for phone UX. LLM fires once post-call for summarization. |
| **Fire-and-forget async call summaries** | `asyncio.create_task()` after hangup so TwiML response never blocks. Call logs remain fast regardless of GPT latency. |
| **In-memory voice sessions with TTL pruning** | Accepted stateless-restart risk for zero-latency reads during active calls. Right trade for short-lived phone sessions. |
| **Geocoding cache layer** | `CachedGeocoder` wraps Google Maps with a DB-backed `geocoding_cache` table — prevents repeated paid API calls for the same address. |
| **Gender-aware fuzzy service matching** | `SequenceMatcher` alone matches "haircut" to both Men's and Women's — added a keyword-priority override layer. |
| **Event-driven promo trigger system** | 5 lifecycle trigger points (`AT_CHAT_START`, `AFTER_EMAIL_CAPTURE`, etc.) with daily impression dedup via `(identity_key, day_bucket)` composite key. Same user same day never sees the same promo twice. |
| **Async all the way down** | `asyncpg` + `AsyncSQLAlchemy` + `AsyncOpenAI` + `httpx`. No blocking calls in the hot path — handles concurrent voice + chat + webhooks without thread contention. |
| **Raw SQL migrations over ORM migrations** | 18 progressive SQL files (`000`–`017`). More transparent, easier to review, avoids Alembic footguns in early-stage product. |

---

## Full Tech Stack

### Backend

| Layer | Choice | Version |
|---|---|---|
| Framework | FastAPI (async) | 0.115.6 |
| Server | Uvicorn | — |
| Database | PostgreSQL | 16 |
| Driver | asyncpg | 0.29.0 |
| ORM | SQLAlchemy (async) | 2.0 |
| Validation | Pydantic (v2) + Pydantic Settings | — |
| Vector store | pgvector | 0.3.6 |
| LLM | OpenAI Python SDK (gpt-4o-mini + text-embedding-3-small) | 1.61.0 |
| Telephony | Twilio SDK (Voice/IVR, SMS, WhatsApp) | 9.2.2 |
| Token counting | tiktoken | 0.8.0 |
| Auth/Crypto | PyJWT + cryptography + bcrypt | 2.9.0 / 42.0.5 / 5.1.0 |
| HTTP client | httpx (async) | 0.27.2 |
| Email | Resend API | — |
| Geocoding | Google Maps API + DB cache | — |
| Testing & Coverage | pytest + pytest-asyncio + pytest-cov (17 suites: 221 unit tests at 44% `app/` coverage + 55 CI DB integration tests) | 7.1.0 (cov) |
| Linting & Static QA | Ruff (`ruff check --config Backend/pyproject.toml`) + `check_tenant_scoping.py --strict` | 0.17.8 (Ruff) |

### Frontend

| Layer | Choice |
|---|---|
| Framework | Next.js 16.1.1 (App Router) |
| UI | React 19 + TypeScript 5 |
| Styling | Tailwind CSS v4 |
| Animation | Framer Motion 12 |
| Auth | @clerk/nextjs 6 |
| Icons | Lucide React |

### Infrastructure

- GitHub Actions 4-job CI (`.github/workflows/ci.yml`): Ruff lint (`0` errors across `Backend/app`, `Backend/tests`, and `scripts`), `check_tenant_scoping.py --strict`, and 221 unit tests with `pytest-cov` (`44%` statement coverage); `pgvector/pgvector:pg16` migrations (`000`–`017`) + 55 integration tests; frontend `tsc --noEmit` + `npm run lint -- --max-warnings=0` + Next.js build; and Docker Compose build
- Docker Compose (`pgvector/pgvector:pg16`, FastAPI backend, Next.js frontend)
- Vercel-compatible Next.js frontend
- 12-factor env config via Pydantic Settings
- Containerized backend (FastAPI + Uvicorn)

---

## Architecture (high-level)

```
Backend/
├── app/                           ← 44 Python modules (47 incl. `__init__.py`)
│   ├── main.py                    ← 53 global & router routes (health, webhooks, onboarding, RouterGPT)
│   ├── routes_scoped.py           ← 71 tenant-scoped routes under /s/{slug}/... (incl. public_booking.py)
│   ├── core/                      ← Settings, async DB engine, request context, response helpers
│   ├── tenancy/                   ← ShopContext + 5 resolution strategies
│   ├── booking_locking.py         ← Stylist FOR UPDATE locking & SQLSTATE 23P01 409 handling
│   ├── employee_auth.py           ← Salted bcrypt PIN hashing & HS256 employee JWTs
│   ├── models.py / cab_models.py / vector_models.py
│   ├── chat.py                    ← Customer chat
│   ├── owner_chat.py / owner_actions.py
│   ├── voice.py                   ← Voice IVR state machine
│   ├── call_summary.py            ← Post-call summarization
│   ├── rag.py / rag_enhanced.py / vector_search.py
│   ├── public_booking.py          ← ChatGPT Plugin endpoints
│   ├── router_gpt.py              ← RouterGPT discovery & handoff
│   ├── cab_booking.py             ← Cab vertical
│   ├── whatsapp.py                ← WhatsApp dispatch
│   └── ...
├── migrations/                    ← 18 SQL migrations (000_init.sql–017_prevent_double_booking.sql), 28 tables
└── tests/                         ← 17 test_*.py suites (221 DB-free unit tests at 44% app coverage + 55 Postgres/pgvector CI tests)

frontend/
├── src/
│   ├── app/                       ← 15 Next.js App Router pages
│   ├── components/                ← 19 React components (21 files incl. barrel exports)
│   ├── hooks/                     ← 9 custom hooks
│   ├── proxy.ts                   ← Next.js 16 + Clerk route protection (0 TS/ESLint warnings)
│   └── lib/
│       ├── api.ts / api.client.ts ← Browser-facing & proxy API helpers (Clerk Bearer JWT)
│       └── api.server.ts          ← Server-component API helper
```

---

## Scale Signals

| Dimension | Count |
|---|---|
| Python modules | **44** (`47` incl. `__init__.py`) |
| Backend LOC | **27,970** (`Backend/app/` non-`__init__` modules; `28,114` incl. `__init__.py`) |
| API endpoints | **124** (unique routes) |
| Database tables | **28** (25 core ORM + `embedded_chunks`, `geocoding_cache`, `schema_migrations`) |
| DB migrations (raw SQL) | **18** (`000`–`017`) |
| React components | **19** (`21` files incl. barrel exports) |
| Custom React hooks | **9** |
| Frontend pages | **15** |
| Voice IVR stages | **7** |
| LLM integration points | **6 distinct workflows** |
| Promo trigger lifecycle points | **5** |
| Shop resolution methods | **5** |
| Test suites | **17** (`221` DB-free unit tests + `55` Postgres/`pgvector` CI integration tests) |
| Unit statement coverage | **44%** overall `app/` via `pytest-cov` (`74%–99%` on core domain/security modules: `models.py` `99%`, `booking_locking.py` `96%`, `emailer.py` `94%`, `cab_pricing.py` `93%`, `employee_auth.py` `88%`, `onboarding.py` `83%`, `clerk_auth.py` `78%`, `owner_chat.py` `77%`, `auth.py` `76%`, `cab_booking.py` / `router_gpt.py` `74%`) |
| CI quality gates | **0** Ruff errors (`Backend/app`, `Backend/tests`, `scripts`), **0** ESLint errors/warnings (`--max-warnings=0`), **0** TypeScript errors, **0** `CRITICAL`/`HIGH`/`WARNING` tenant-scoping findings |
| External API integrations | **5** (OpenAI, Twilio, Google Maps, Clerk, Resend) |

---

## What Makes This Worthy

- **Two production verticals** with distinct data models, pricing logic, and booking flows — not a demo, not a CRUD app.
- **Multi-channel delivery** — the same booking intent is handled identically across chat UI, Twilio voice call, WhatsApp, and ChatGPT Plugin, with shared tenant context and booking state.
- **Voice agent with no LLM per turn** — a deliberate, defensible architecture that separates Convo from "slap GPT on a phone call" demos. Shows latency and cost reasoning.
- **RouterGPT discovery layer** — positions Convo as a *ChatGPT-native booking network*, not just a standalone tool. The handoff / delegation pattern enables a marketplace model.
- **RAG on call transcripts** — owners can semantically query their call history. High-value enterprise feature built on commodity pgvector infrastructure.
- **Audit logging + RBAC + rate limiting** — security/compliance layer that most side projects skip entirely.
- **Async-first Python backend** — not retrofitted. `asyncpg` + `AsyncSQLAlchemy` + FastAPI means this handles concurrent voice sessions, chat, and webhook processing without thread contention.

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

### Environment

Copying `Backend/.env.example` → `Backend/.env` and `frontend/.env.example` → `frontend/.env.local` is optional for initial local boot with Docker Compose (`env_file` entries have `required: false`) and required when enabling external integrations:
`OPENAI_API_KEY`, `DATABASE_URL`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `CLERK_SECRET_KEY`, `CLERK_FRONTEND_API`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `GOOGLE_MAPS_API_KEY`, `RESEND_API_KEY`.

---

## Status

**Active build.** This is a real product in development, not a demo. Features, architecture, and implementation continue to evolve.

This repo contains the actual backend, AI workflows, voice agent, scheduling logic, and integrations.

---

## About the Author

**Bhoomi Gupta** — Computer Science Engineer (AI & ML).

- GitHub: https://github.com/bhoomiguptaaa

---

## License

Proprietary — All rights reserved.

The architecture, design decisions, and engineering patterns are publicly documented here for portfolio and educational reference. Production code, business logic, and brand assets are not licensed for reuse.

---

<div align="center">

*The phone shouldn't be a job. Let an AI take the calls.*

</div>
