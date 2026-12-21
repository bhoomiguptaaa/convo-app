/**
 * Clerk Proxy (Next.js 16) - Route Protection for Convo
 *
 * PUBLIC routes (no Clerk login required):
 * - / (home), /owner-landing(.*)
 * - /sign-in(.*), /sign-up(.*)
 * - /chat(.*), /s/:slug/chat(.*), /s/:slug/cab(.*) (guest customer booking)
 * - /employee(.*) (stylist PIN portal - uses HS256 employee JWT)
 * - /api/backend(.*), /api/webhook(.*)
 *
 * PROTECTED routes (require authenticated Clerk session):
 * - /onboarding(.*), /dashboard(.*)
 * - /s/:slug/owner(.*), /s/:slug/setup(.*)
 */

import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Define public routes that DON'T require authentication
const isPublicRoute = createRouteMatcher([
  // Home, public owner demo, owner portal landing & auth pages
  "/",
  "/demo(.*)",
  "/owner-landing(.*)",
  "/sign-in(.*)",
  "/sign-up(.*)",

  // API webhooks & backend proxy routes (auth handled upstream)
  "/api/webhook(.*)",
  "/api/backend(.*)",

  // Guest customer booking flows (PUBLIC - no Clerk login needed)
  "/chat(.*)",
  "/s/([^/]+)/chat(.*)",
  "/s/([^/]+)/cab(.*)",

  // Employee portal (PUBLIC - employees have their own PIN/JWT auth)
  "/employee(.*)",
]);

// Routes that REQUIRE Clerk authentication (owner portal, setup, onboarding)
const isProtectedOwnerRoute = createRouteMatcher([
  "/onboarding(.*)",
  "/dashboard(.*)",
  "/s/([^/]+)/owner(.*)",
  "/s/([^/]+)/setup(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedOwnerRoute(req)) {
    await auth.protect();
    return;
  }

  if (isPublicRoute(req)) {
    return;
  }

  await auth.protect();
});

export const config = {
  matcher: [
    // Run proxy on all routes except static files and Next.js internals
    "/((?!.+\\.[\\w]+$|_next).*)",
    "/",
    "/(api|trpc)(.*)",
  ],
};
