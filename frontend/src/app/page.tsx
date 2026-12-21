import Link from "next/link";
import {
  ArrowRight,
  Car,
  ExternalLink,
  LayoutDashboard,
  Lock,
  MessageSquare,
  PhoneCall,
  ShieldCheck,
  Users,
} from "lucide-react";
import { BackendWakeupBanner } from "@/components/BackendWakeupBanner";
import {
  ArchitectureDiagram,
  ConcurrencyRaceDemo,
  DashboardShowcase,
  HeroSection,
} from "@/components/landing";
import {
  Badge,
  Card,
  CardContent,
  LinkButton,
  PortalHeader,
} from "@/components/ui";

const HEADER_LINKS = [
  { href: "#live-demos", label: "Demos" },
  { href: "#under-the-hood", label: "Under the Hood" },
] as const;

const DEMO_PORTALS = [
  {
    id: "customer",
    role: "Customer",
    badge: "Public Flow",
    badgeVariant: "neutral" as const,
    title: "Conversational Guest Booking",
    description:
      "Chat naturally to check stylist openings, match promos, and lock an appointment slot in real time.",
    ctaLabel: "Book as a Guest",
    ctaHref: "/s/atelier-studio/chat",
    secondaryHref: "/s/metro-cab/cab",
    secondaryLabel: "Try Metro Cab Quote",
    icon: MessageSquare,
  },
  {
    id: "owner",
    role: "Owner",
    badge: "No signup required",
    badgeVariant: "accent" as const,
    title: "Interactive Owner Dashboard",
    description:
      "Inspect services, staff schedules, AI post-call transcripts, and 7d/30d revenue analytics cleanly.",
    ctaLabel: "Explore Owner Dashboard",
    ctaHref: "/demo/owner",
    icon: LayoutDashboard,
  },
  {
    id: "staff",
    role: "Staff",
    badge: "Demo PIN: 1234",
    badgeVariant: "neutral" as const,
    title: "Stylist Schedule Portal",
    description:
      "Sign in with a stylist PIN to check assigned bookings in the shop timezone and request time off.",
    ctaLabel: "Open Stylist Portal",
    ctaHref: "/employee/atelier-studio",
    icon: Users,
  },
] as const;

const ARCHITECTURE_HIGHLIGHTS = [
  {
    title: "No double bookings",
    description:
      "Row-level SELECT ... FOR UPDATE locking paired with PostgreSQL btree_gist partial exclusion constraints (23P01 → 409 Conflict).",
    icon: Lock,
  },
  {
    title: "Isolated shop data",
    description:
      "Immutable ShopContext + shop_id foreign keys verified on every commit by a strict static AST scoping gate.",
    icon: ShieldCheck,
  },
  {
    title: "Chat, voice, and WhatsApp support",
    description:
      "One booking engine across web chat, deterministic 7-stage Twilio voice IVR with async post-call summaries, and WhatsApp workflows.",
    icon: PhoneCall,
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
      <BackendWakeupBanner />

      <PortalHeader
        subtitle="Multi-Tenant AI Booking"
        navLinks={HEADER_LINKS}
        rightSlot={
          <>
            <LinkButton href="/sign-in" variant="ghost" size="sm">
              Sign In
            </LinkButton>
            <LinkButton href="/onboarding" variant="primary" size="sm">
              Get Started
            </LinkButton>
          </>
        }
      />

      <main className="flex-1">
        {/* Section 1: Split Hero */}
        <HeroSection />

        {/* Section 2: Three Interactive Demo Buttons + Product Screenshots */}
        <section
          id="live-demos"
          aria-labelledby="live-demos-heading"
          className="border-t border-slate-800/90 bg-[#090d16]"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-12">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div>
                <Badge variant="accent">Interactive Demos</Badge>
                <h2
                  id="live-demos-heading"
                  className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-slate-50"
                >
                  Experience every role in seconds
                </h2>
                <p className="mt-2 text-sm sm:text-base text-slate-300 max-w-2xl">
                  Jump directly into a customer booking conversation, explore the read-only owner console, or sign in as staff.
                </p>
              </div>
              <Link
                href="/owner-landing"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-300 hover:text-indigo-200 transition-colors shrink-0"
              >
                Sign in to your own workspace
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {DEMO_PORTALS.map((portal) => {
                const Icon = portal.icon;
                return (
                  <Card
                    key={portal.id}
                    interactive
                    className="h-full flex flex-col justify-between p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-5">
                        <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
                          <Icon className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <Badge variant={portal.badgeVariant}>
                          {portal.badge}
                        </Badge>
                      </div>

                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {portal.role}
                      </p>
                      <h3 className="mt-1 text-lg font-semibold text-slate-50">
                        {portal.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-300">
                        {portal.description}
                      </p>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-800/90 space-y-2.5">
                      <LinkButton
                        href={portal.ctaHref}
                        variant={portal.id === "owner" ? "primary" : "secondary"}
                        size="md"
                        className="w-full justify-between"
                      >
                        <span>{portal.ctaLabel}</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </LinkButton>

                      {"secondaryHref" in portal && portal.secondaryHref && (
                        <Link
                          href={portal.secondaryHref}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 hover:text-indigo-200 transition-colors pt-1"
                        >
                          <Car className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{portal.secondaryLabel}</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>

            <DashboardShowcase />
          </div>
        </section>

        {/* Section 3: Under the Hood */}
        <section
          id="under-the-hood"
          aria-labelledby="under-the-hood-heading"
          className="border-t border-slate-800/90 bg-[#0b101b]"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div>
              <Badge variant="accent">Architecture</Badge>
              <h2
                id="under-the-hood-heading"
                className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-slate-50"
              >
                Under the hood
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-300 max-w-2xl">
                Built around an async FastAPI core that keeps web chat, Twilio Voice IVR, and cab quoting synchronized with strict tenant isolation.
              </p>
            </div>

            <ArchitectureDiagram />

            <div className="grid gap-5 md:grid-cols-3">
              {ARCHITECTURE_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                const isVoiceCard = item.title === "Chat, voice, and WhatsApp support";
                return (
                  <Card key={item.title} className="h-full">
                    <CardContent className="space-y-3 flex flex-col justify-between h-full">
                      <div className="space-y-3">
                        <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
                          <Icon className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <h3 className="text-base font-semibold text-slate-50">
                          {item.title}
                        </h3>
                        <p className="text-sm leading-relaxed text-slate-300">
                          {item.description}
                        </p>
                      </div>
                      {isVoiceCard && (
                        <div className="pt-2">
                          <Link
                            href="/demo/voice"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 hover:text-indigo-200 transition-colors"
                          >
                            <span>Try interactive Voice IVR simulator</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            <ConcurrencyRaceDemo />
          </div>
        </section>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-slate-800/90 bg-[#090d16]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p>© 2026 Convo · Multi-Tenant AI Booking Platform</p>
          <nav aria-label="Footer links" className="flex flex-wrap items-center gap-5">
            <a
              href="https://github.com/bhoomiguptaaa/convo-app"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-slate-300 hover:text-slate-50 transition-colors"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <a
              href="https://convo-app-7z9e.onrender.com/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-slate-300 hover:text-slate-50 transition-colors"
            >
              <span>Live API Docs</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <Link
              href="/onboarding/cab"
              className="text-slate-300 hover:text-slate-50 transition-colors"
            >
              Cab Setup
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
