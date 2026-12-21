"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, BarChart3, LayoutDashboard, MessageSquare, Users } from "lucide-react";
import { Badge, SegmentedControl, type SegmentedOption } from "@/components/ui";

type ShowcaseTab = "owner" | "analytics" | "chat" | "staff";

interface ShowcaseItem {
  id: ShowcaseTab;
  label: string;
  url: string;
  title: string;
  caption: string;
  href: string;
  hrefLabel: string;
  imageSrc: string;
  width: number;
  height: number;
  tag: string;
}

const SHOWCASE_ITEMS: readonly ShowcaseItem[] = [
  {
    id: "owner",
    label: "Owner Command",
    url: "convo.app/s/atelier-studio/owner",
    title: "Owner Command & Call Summaries",
    caption:
      "Manage services, stylists, promo wizards, timezone-aligned schedule grids, and AI post-call voice transcripts in one workspace.",
    href: "/demo/owner",
    hrefLabel: "Open Owner Demo",
    imageSrc: "/showcase/04-owner-dashboard.png",
    width: 2240,
    height: 2294,
    tag: "Tenant RBAC",
  },
  {
    id: "analytics",
    label: "Analytics",
    url: "convo.app/s/atelier-studio/owner#analytics",
    title: "Revenue Analytics & RAG Insights",
    caption:
      "Track 7-day and 30-day revenue trends, service utilization, and pgvector-grounded recommendations across customer calls and bookings.",
    href: "/demo/owner",
    hrefLabel: "Explore Analytics Demo",
    imageSrc: "/showcase/05-owner-analytics.png",
    width: 2240,
    height: 2148,
    tag: "pgvector RAG",
  },
  {
    id: "chat",
    label: "Booking Chat",
    url: "convo.app/s/atelier-studio/chat",
    title: "AI Guest Booking Experience",
    caption:
      "Natural-language slot discovery with guided time chips, active promo matching, and transactional double-booking prevention.",
    href: "/s/atelier-studio/chat",
    hrefLabel: "Try Guest Chat",
    imageSrc: "/showcase/02-guest-chat.png",
    width: 2312,
    height: 2072,
    tag: "Public Flow",
  },
  {
    id: "staff",
    label: "Stylist Portal",
    url: "convo.app/employee/atelier-studio",
    title: "Stylist PIN Portal",
    caption:
      "PIN-authenticated daily schedule view and time-off workflow secured with bcrypt verification and signed HS256 JWT tokens.",
    href: "/employee/atelier-studio",
    hrefLabel: "Open Staff Portal",
    imageSrc: "/showcase/03-employee-portal.png",
    width: 1280,
    height: 800,
    tag: "Demo PIN 1234",
  },
];

const TAB_OPTIONS: readonly SegmentedOption<ShowcaseTab>[] = [
  {
    value: "owner",
    label: "Owner Command",
    icon: <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  {
    value: "analytics",
    label: "Analytics",
    icon: <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  {
    value: "chat",
    label: "Guest Chat",
    icon: <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  {
    value: "staff",
    label: "Stylist Portal",
    icon: <Users className="w-3.5 h-3.5" aria-hidden="true" />,
  },
];

export function DashboardShowcase() {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>("owner");
  const activeItem =
    SHOWCASE_ITEMS.find((item) => item.id === activeTab) ?? SHOWCASE_ITEMS[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-50">
            Inside the Platform
          </h3>
          <p className="text-sm text-slate-300 mt-0.5">
            Live screens from the owner dashboard, analytics engine, booking chat, and staff portal.
          </p>
        </div>

        <div className="overflow-x-auto pb-1 sm:pb-0">
          <SegmentedControl
            options={TAB_OPTIONS}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Product screenshot views"
            size="sm"
          />
        </div>
      </div>

      {/* Browser Frame */}
      <div className="rounded-2xl bg-[#111726] border border-slate-800/90 overflow-hidden shadow-2xl">
        {/* Browser Chrome Header */}
        <div className="px-4 py-3 bg-[#182034] border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-600" />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-600" />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-600" />
            </div>
            <div className="px-3 py-1 rounded-lg bg-[#090d16] border border-slate-800/90 text-xs font-mono text-slate-300 truncate max-w-[260px] sm:max-w-sm">
              {activeItem.url}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Badge variant="accent">{activeItem.tag}</Badge>
            <Link
              href={activeItem.href}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-300 hover:text-indigo-200 transition-colors"
            >
              {activeItem.hrefLabel}
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Screenshot Container */}
        <div className="bg-[#090d16] p-3 sm:p-5">
          <div className="rounded-xl overflow-hidden border border-slate-800/90 bg-[#090d16]">
            <Image
              src={activeItem.imageSrc}
              alt={`${activeItem.title} — ${activeItem.caption}`}
              width={activeItem.width}
              height={activeItem.height}
              priority
              className="w-full h-auto max-h-[540px] object-contain object-top mx-auto"
            />
          </div>
        </div>

        {/* Caption Bar */}
        <div className="px-5 py-4 bg-[#111726] border-t border-slate-800/90 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-slate-50">
              {activeItem.title}
            </p>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
              {activeItem.caption}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default DashboardShowcase;
