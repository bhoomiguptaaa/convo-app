# Convo Frontend (Next.js 16)

Multi-tenant web interface for **Convo**, built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, and Clerk authentication.

## Key Routes

| Route | Purpose |
|---|---|
| `/` | Platform hub linking owner portal, onboarding, employee portal, and booking chat |
| `/chat` | Customer salon booking chat with live slot holds, promo evaluation, and tracking |
| `/s/[slug]/owner` | Salon owner dashboard (services, staff, promos, call transcripts, AskConvo RAG, analytics) |
| `/s/[slug]/owner/cab` & `/s/[slug]/cab/book` | Dynamic-pricing cab dispatch owner dashboard and customer booking flow |
| `/onboarding` & `/onboarding/cab` | Clerk-authenticated shop and cab-fleet onboarding workflows |
| `/employee` & `/employee/[slug]` | Shop-scoped employee portal (`bcrypt` PIN login + signed HS256 JWT sessions) |

## API Proxy & Auth

- Browser helpers in `src/lib/api.ts`, `src/lib/api.client.ts`, `src/lib/owner-utils.ts`, and `src/components/AskConvo.tsx` default to the same-origin proxy `/api/backend` unless `NEXT_PUBLIC_API_BASE` is explicitly set.
- `src/app/api/backend/[...path]/route.ts` forwards requests to `BACKEND_URL` (default `http://127.0.0.1:8000`) so browser traffic avoids cross-origin issues in deployment.
- Route protection is enforced by `src/proxy.ts` using `@clerk/nextjs/server` (`clerkMiddleware`). Owner and onboarding routes require a valid Clerk session; customer booking, webhooks, landing pages, and the employee portal remain publicly accessible (with backend API auth enforced on protected endpoints).

## Local Development

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
# -> http://localhost:3000
```

### Environment Variables

See `frontend/.env.example` for all supported variables:
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` — Clerk auth (blank enables Clerk Keyless Mode in local `next dev`)
- `BACKEND_URL` — Server-side upstream backend URL used by `/api/backend/[...path]` and Server Components
- `NEXT_PUBLIC_API_BASE` — Optional direct browser API base override (leave blank to use `/api/backend`)
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` — Optional client-side geocoding for onboarding

## Verification

```bash
cd frontend
npx tsc --noEmit
npm run lint -- --max-warnings=0
npm run build
```
