"use client";

import React, { useState } from "react";
import { ArrowRight, Car, LayoutDashboard, MessageSquare, Scissors } from "lucide-react";
import { Badge, LinkButton, SegmentedControl, type SegmentedOption } from "@/components/ui";
import { AnimatedBookingChat, type DemoVertical } from "./AnimatedBookingChat";

const VERTICAL_OPTIONS: readonly SegmentedOption<DemoVertical>[] = [
  {
    value: "salon",
    label: "Salon",
    icon: <Scissors className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  {
    value: "cab",
    label: "Cab",
    icon: <Car className="w-3.5 h-3.5" aria-hidden="true" />,
  },
];

const HERO_COPY: Record<
  DemoVertical,
  {
    subtitle: string;
    chatHref: string;
    chatLabel: string;
  }
> = {
  salon: {
    subtitle:
      "Automate appointments, stylist matching, promos, and Twilio voice call logs inside isolated multi-tenant workspaces.",
    chatHref: "/s/atelier-studio/chat",
    chatLabel: "Open Booking Chat",
  },
  cab: {
    subtitle:
      "Automate distance-based fare quotes, vehicle tier selection, driver assignment, and pickup scheduling in isolated workspaces.",
    chatHref: "/s/metro-cab/cab",
    chatLabel: "Open Cab Quoting",
  },
};

export function HeroSection() {
  const [vertical, setVertical] = useState<DemoVertical>("salon");
  const activeCopy = HERO_COPY[vertical];

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
      <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
        {/* Left Column */}
        <div className="lg:col-span-6 space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="accent">Multi-Tenant AI Operations</Badge>
          </div>

          <div>
            <SegmentedControl
              options={VERTICAL_OPTIONS}
              value={vertical}
              onChange={setVertical}
              ariaLabel="Choose industry preview"
              size="sm"
            />
          </div>

          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-50 leading-[1.1]">
            Your 24/7 AI front desk
          </h1>

          <p className="text-base sm:text-lg leading-relaxed text-slate-300 max-w-xl">
            {activeCopy.subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <LinkButton href="#live-demos" variant="primary" size="lg">
              <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
              Try Live Demo
            </LinkButton>
            <LinkButton href={activeCopy.chatHref} variant="secondary" size="lg">
              <MessageSquare className="w-4 h-4 text-indigo-300" aria-hidden="true" />
              {activeCopy.chatLabel}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </LinkButton>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
            <span>FastAPI · PostgreSQL 16 (pgvector + btree_gist)</span>
            <span>Next.js 16 · Clerk Core 3 · Twilio Voice</span>
          </div>
        </div>

        {/* Right Column: Live Animated Booking Chat */}
        <div className="lg:col-span-6">
          <AnimatedBookingChat key={vertical} vertical={vertical} />
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
