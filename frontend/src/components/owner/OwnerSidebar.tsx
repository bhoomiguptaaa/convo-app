"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Calendar,
  Car,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquare,
  Phone,
  Scissors,
  Tag,
  UserSearch,
  Users,
  X,
} from "lucide-react";
import { Badge, ConvoBrandMark } from "@/components/ui";
import { getTimeZoneShortLabel, normalizeTimeZone } from "@/lib/timezone";

export type OwnerNavSection =
  | "overview"
  | "schedule"
  | "analytics"
  | "services"
  | "stylists"
  | "promos"
  | "calls"
  | "customers"
  | "audit";

interface OwnerSidebarProps {
  shopName: string;
  shopSlug: string;
  shopTimezone?: string;
  activeSection: OwnerNavSection;
  onSelectSection: (section: OwnerNavSection) => void;
  counts?: {
    services?: number;
    stylists?: number;
    promos?: number;
    calls?: number;
    pendingTimeOff?: number;
    auditEvents?: number;
  };
  cabHref: string;
  employeeHref: string;
  chatHref: string;
  authActionLabel: string;
  authActionType: "sign-in" | "sign-out";
  authActionHref?: string;
  onSignOut?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const NAV_ITEMS: Array<{
  id: OwnerNavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  countKey?: keyof NonNullable<OwnerSidebarProps["counts"]>;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "schedule", label: "Schedule", icon: Calendar },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "services", label: "Services", icon: Scissors, countKey: "services" },
  { id: "stylists", label: "Stylists", icon: Users, countKey: "stylists" },
  { id: "promos", label: "Promos", icon: Tag, countKey: "promos" },
  { id: "calls", label: "Call Summaries", icon: Phone, countKey: "calls" },
  {
    id: "customers",
    label: "Customers & Time Off",
    icon: UserSearch,
    countKey: "pendingTimeOff",
  },
  {
    id: "audit",
    label: "Audit Log",
    icon: Activity,
    countKey: "auditEvents",
  },
];

function SidebarContent({
  shopName,
  shopSlug,
  shopTimezone,
  activeSection,
  onSelectSection,
  counts,
  cabHref,
  employeeHref,
  chatHref,
  authActionLabel,
  authActionType,
  authActionHref,
  onSignOut,
  onCloseMobile,
}: OwnerSidebarProps) {
  const tzLabel = getTimeZoneShortLabel(normalizeTimeZone(shopTimezone));

  const handleNav = (id: OwnerNavSection) => {
    onSelectSection(id);
    onCloseMobile?.();
  };

  return (
    <div className="h-full flex flex-col bg-[#111726] border-r border-slate-800/90">
      {/* Shop Identity */}
      <div className="p-4 border-b border-slate-800/90 flex items-start justify-between gap-2">
        <Link
          href="/"
          className="flex items-start gap-3 min-w-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-xl"
        >
          <ConvoBrandMark />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-50 truncate leading-tight">
              {shopName}
            </p>
            <p className="text-xs font-mono text-slate-400 truncate mt-0.5">
              /{shopSlug}
            </p>
            <Badge variant="accent" className="mt-2">
              {tzLabel}
            </Badge>
          </div>
        </Link>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-50 hover:bg-[#182034] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Primary Nav */}
      <nav aria-label="Owner dashboard navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const badgeValue = item.countKey ? counts?.[item.countKey] : undefined;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs sm:text-[13px] font-medium transition-colors cursor-pointer ${
                isActive
                  ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                  : "text-slate-300 border border-transparent hover:text-slate-50 hover:bg-[#182034]/75"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof badgeValue === "number" && badgeValue > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[11px] tabular-nums ${
                    isActive
                      ? "bg-indigo-500/30 text-indigo-200"
                      : "bg-[#182034] text-slate-300 border border-slate-700/80"
                  }`}
                >
                  {badgeValue}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Utilities */}
      <div className="p-3 border-t border-slate-800/90 space-y-1">
        <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Portals
        </p>
        <Link
          href={cabHref}
          onClick={onCloseMobile}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-slate-50 hover:bg-[#182034]/75 transition-colors"
        >
          <Car className="w-4 h-4 text-indigo-300 shrink-0" aria-hidden="true" />
          <span>Cab Services</span>
        </Link>
        <Link
          href={employeeHref}
          onClick={onCloseMobile}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-slate-50 hover:bg-[#182034]/75 transition-colors"
        >
          <Users className="w-4 h-4 text-indigo-300 shrink-0" aria-hidden="true" />
          <span>Employee Portal</span>
        </Link>
        <Link
          href={chatHref}
          onClick={onCloseMobile}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-slate-50 hover:bg-[#182034]/75 transition-colors"
        >
          <MessageSquare className="w-4 h-4 text-indigo-300 shrink-0" aria-hidden="true" />
          <span>Guest Chat</span>
        </Link>

        <div className="pt-2 mt-2 border-t border-slate-800/90">
          {authActionType === "sign-out" ? (
            <button
              type="button"
              onClick={onSignOut}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{authActionLabel}</span>
            </button>
          ) : (
            <Link
              href={authActionHref || "/sign-in"}
              onClick={onCloseMobile}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium bg-indigo-500 text-white hover:bg-indigo-400 transition-colors"
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{authActionLabel}</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function OwnerSidebar(props: OwnerSidebarProps) {
  return (
    <>
      {/* Fixed 240px Desktop Rail */}
      <aside className="hidden lg:block w-[240px] shrink-0">
        <div className="sticky top-0 h-screen">
          <SidebarContent {...props} onCloseMobile={undefined} />
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {props.mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={props.onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[260px] max-w-[85vw] h-full shadow-2xl">
            <SidebarContent {...props} />
          </aside>
        </div>
      )}
    </>
  );
}

export default OwnerSidebar;
