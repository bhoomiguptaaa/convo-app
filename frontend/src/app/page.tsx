import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  Car,
  LayoutDashboard,
  LogIn,
  MessageSquare,
  Phone,
  Scissors,
  ShieldCheck,
  Sparkles,
  Store,
  UserPlus,
  Users,
} from "lucide-react";
import { BackendWakeupBanner } from "@/components/BackendWakeupBanner";

const WORKFLOW_CARDS = [
  {
    href: "/owner-landing",
    title: "Owner Portal",
    description:
      "Manage services, staff schedules, promotions, call summaries, and shop analytics.",
    cta: "Open Owner Portal",
    icon: Store,
    accentClass: "text-[#00d4ff] border-[#00d4ff]/25 bg-[#00d4ff]/10",
  },
  {
    href: "/onboarding",
    title: "Create a New Shop",
    description:
      "Launch a dedicated tenant workspace and configure services and staff in minutes.",
    cta: "Start Shop Onboarding",
    icon: Sparkles,
    accentClass: "text-[#a855f7] border-[#a855f7]/25 bg-[#a855f7]/10",
  },
  {
    href: "/onboarding/cab",
    title: "Cab Service Setup",
    description:
      "Set up distance-based ride quoting, vehicle pricing tiers, drivers, and dispatch.",
    cta: "Configure Cab Service",
    icon: Car,
    accentClass: "text-[#34d399] border-[#34d399]/25 bg-[#34d399]/10",
  },
  {
    href: "/employee",
    title: "Employee Portal",
    description:
      "Review upcoming daily appointments and submit time-off requests using your shop slug.",
    cta: "Open Employee Portal",
    icon: Users,
    accentClass: "text-[#ec4899] border-[#ec4899]/25 bg-[#ec4899]/10",
  },
  {
    href: "/s/atelier-studio/chat",
    title: "Customer Booking Chat",
    description:
      "Book appointments conversationally with real-time slot holds and promo matching.",
    cta: "Launch Booking Chat",
    icon: MessageSquare,
    accentClass: "text-[#00d4ff] border-[#00d4ff]/25 bg-[#00d4ff]/10",
  },
] as const;

const CAPABILITIES = [
  {
    title: "Multi-Tenant Storefronts",
    description:
      "Every business operates in an isolated tenant workspace addressed by its custom slug.",
    icon: ShieldCheck,
  },
  {
    title: "Omnichannel Scheduling",
    description:
      "Consistent booking state across web chat, Twilio Voice IVR, SMS, WhatsApp, and GPT actions.",
    icon: Phone,
  },
  {
    title: "Service & Fleet Verticals",
    description:
      "Built-in domain workflows for salon and barbershop appointments as well as cab dispatch.",
    icon: Scissors,
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#0a0e1a] text-white flex flex-col">
      <BackendWakeupBanner />
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-50 backdrop-blur-xl bg-[#0a0e1a]/85 border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00d4ff] via-[#a855f7] to-[#ec4899] flex items-center justify-center shadow-lg">
              <Store className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-lg font-bold tracking-tight text-white">
                Convo
              </span>
              <span className="block text-xs text-gray-400">
                AI Booking &amp; Operations
              </span>
            </div>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="flex flex-wrap items-center gap-2 sm:gap-3"
          >
            <Link
              href="/owner-landing"
              className="text-xs sm:text-sm px-3 py-1.5 rounded-full glass border border-white/10 text-gray-300 hover:text-white hover:border-[#00d4ff]/50 transition-colors"
            >
              Owner Portal
            </Link>
            <Link
              href="/employee"
              className="text-xs sm:text-sm px-3 py-1.5 rounded-full glass border border-white/10 text-gray-300 hover:text-white hover:border-[#a855f7]/50 transition-colors"
            >
              Employee Portal
            </Link>
            <Link
              href="/s/atelier-studio/chat"
              className="text-xs sm:text-sm px-3 py-1.5 rounded-full glass border border-white/10 text-gray-300 hover:text-white hover:border-[#34d399]/50 transition-colors"
            >
              Customer Chat
            </Link>
            <Link
              href="/sign-in"
              className="text-xs sm:text-sm px-3.5 py-1.5 rounded-full glass border border-white/15 text-white hover:border-[#00d4ff]/60 transition-colors inline-flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5 text-[#00d4ff]" aria-hidden="true" />
              Sign In
            </Link>
            <Link
              href="/sign-up"
              className="text-xs sm:text-sm px-3.5 py-1.5 rounded-full btn-neon inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Up
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-16 pb-12 text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass border border-white/10 text-xs text-gray-300 mb-6">
            <Calendar className="w-3.5 h-3.5 text-[#00d4ff]" aria-hidden="true" />
            <span>Multi-Tenant Booking for Service &amp; Cab Businesses</span>
          </div>

          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight mb-5">
            Run{" "}
            <span className="gradient-text">
              Conversational Bookings &amp; Operations
            </span>{" "}
            in One Place
          </h1>

          <p className="text-base sm:text-lg text-gray-400 max-w-2xl mx-auto mb-8">
            Convo unifies AI booking chat, voice IVR call summaries, RAG-backed
            owner insights, employee schedules, and cab dispatch inside isolated
            tenant workspaces.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/demo/owner"
              className="px-5 py-2.5 rounded-xl btn-neon text-sm inline-flex items-center gap-2"
            >
              <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
              View Demo Dashboard
            </Link>
            <Link
              href="/s/atelier-studio/chat"
              className="px-5 py-2.5 rounded-xl btn-glass text-sm inline-flex items-center gap-2"
            >
              Try Booking Chat
              <MessageSquare className="w-4 h-4 text-[#00d4ff]" aria-hidden="true" />
            </Link>
            <Link
              href="/owner-landing"
              className="px-5 py-2.5 rounded-xl btn-glass text-sm inline-flex items-center gap-2"
            >
              Go to Owner Portal
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/onboarding"
              className="px-5 py-2.5 rounded-xl btn-glass text-sm inline-flex items-center gap-2"
            >
              Create a New Shop
              <Sparkles className="w-4 h-4 text-[#a855f7]" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* Workflow Entry Points */}
        <section
          aria-labelledby="workflows-heading"
          className="max-w-6xl mx-auto px-4 sm:px-6 pb-14"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <h2
              id="workflows-heading"
              className="text-xl font-semibold text-white"
            >
              Workspace Entry Points
            </h2>
            <p className="text-sm text-gray-400">
              Choose the portal for your role or start onboarding a new tenant.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {WORKFLOW_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.href}
                  href={card.href}
                  className="glass-card glass-hover rounded-2xl p-6 flex flex-col justify-between transition-all group"
                >
                  <div>
                    <div
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center mb-4 ${card.accentClass}`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg font-semibold text-white mb-2">
                      {card.title}
                    </h3>
                    <p className="text-sm text-gray-400 mb-5">
                      {card.description}
                    </p>
                  </div>

                  <span className="text-sm font-medium text-[#00d4ff] inline-flex items-center gap-1.5 group-hover:gap-2.5 transition-all">
                    {card.cta}
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}

            {/* Account Access Card */}
            <div className="glass-card rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-xl border border-white/15 bg-white/5 flex items-center justify-center mb-4 text-white">
                  <LogIn className="w-5 h-5 text-[#a855f7]" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-semibold text-white mb-2">
                  Account Access
                </h3>
                <p className="text-sm text-gray-400 mb-5">
                  Sign in to manage existing shops or register a new Clerk
                  account before onboarding.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/sign-in"
                  className="px-4 py-2 rounded-lg btn-glass text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#00d4ff]" aria-hidden="true" />
                  Sign In
                </Link>
                <Link
                  href="/sign-up"
                  className="px-4 py-2 rounded-lg btn-neon text-sm inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Up
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture Highlights */}
        <section
          aria-labelledby="capabilities-heading"
          className="max-w-6xl mx-auto px-4 sm:px-6 pb-16"
        >
          <h2 id="capabilities-heading" className="sr-only">
            Platform Capabilities
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="glass rounded-2xl p-5 border border-white/10"
                >
                  <Icon
                    className="w-5 h-5 text-[#00d4ff] mb-3"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-white mb-1.5">
                    {item.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-gray-400">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 bg-[#0a0e1a]/90">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-gray-400">
          <p>Convo Multi-Tenant Booking &amp; Operations Platform</p>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-4">
            <Link href="/demo/owner" className="hover:text-white transition-colors">
              Owner Demo
            </Link>
            <Link href="/owner-landing" className="hover:text-white transition-colors">
              Owner Portal
            </Link>
            <Link href="/onboarding" className="hover:text-white transition-colors">
              Onboarding
            </Link>
            <Link href="/onboarding/cab" className="hover:text-white transition-colors">
              Cab Setup
            </Link>
            <Link href="/employee" className="hover:text-white transition-colors">
              Employee Portal
            </Link>
            <Link href="/s/atelier-studio/chat" className="hover:text-white transition-colors">
              Customer Chat
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
