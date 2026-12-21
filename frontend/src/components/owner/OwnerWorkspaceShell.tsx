"use client";

import React, { useState } from "react";
import { Menu, Sparkles } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { OwnerSidebar, type OwnerNavSection } from "./OwnerSidebar";
import { TodayKpiBar } from "./TodayKpiBar";
import { AiAssistantPanel, type AssistantTab } from "./AiAssistantPanel";
import type { OwnerMessage } from "@/lib/owner-types";

interface OwnerWorkspaceShellProps {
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

  // KPI strip
  todayBookingsCount: number;
  periodBookingsTotal: number;
  bookingsDeltaPercent?: number;
  estimatedRevenueCents: number;
  completedCount: number;
  noShowRate: number;
  noShowCount: number;
  activeStaffCount: number;
  pendingTimeOffCount: number;
  demoBanner?: React.ReactNode;
  alertBanner?: React.ReactNode;

  // Right AI panel
  messages: OwnerMessage[];
  inputValue: string;
  onInputChange: (value: string) => void;
  onSendMessage: (text: string) => void;
  chatLoading: boolean;
  quickActions: readonly string[];
  suggestedChips?: readonly string[];
  onChipClick: (chip: string) => void;
  bottomRef?: React.RefObject<HTMLDivElement | null>;
  askContent: React.ReactNode;
  assistantTab?: AssistantTab;
  onAssistantTabChange?: (tab: AssistantTab) => void;

  children: React.ReactNode;
}

export function OwnerWorkspaceShell({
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
  todayBookingsCount,
  periodBookingsTotal,
  bookingsDeltaPercent,
  estimatedRevenueCents,
  completedCount,
  noShowRate,
  noShowCount,
  activeStaffCount,
  pendingTimeOffCount,
  demoBanner,
  alertBanner,
  messages,
  inputValue,
  onInputChange,
  onSendMessage,
  chatLoading,
  quickActions,
  suggestedChips,
  onChipClick,
  bottomRef,
  askContent,
  assistantTab,
  onAssistantTabChange,
  children,
}: OwnerWorkspaceShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileAiOpen, setMobileAiOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50 flex">
      <OwnerSidebar
        shopName={shopName}
        shopSlug={shopSlug}
        shopTimezone={shopTimezone}
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        counts={counts}
        cabHref={cabHref}
        employeeHref={employeeHref}
        chatHref={chatHref}
        authActionLabel={authActionLabel}
        authActionType={authActionType}
        authActionHref={authActionHref}
        onSignOut={onSignOut}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar for Mobile Nav & Tablet AI Drawer */}
        <div className="xl:hidden sticky top-0 z-30 bg-[#090d16]/90 backdrop-blur-xl border-b border-slate-800/90 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </Button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-50 truncate">
                {shopName}
              </p>
              <p className="text-xs text-slate-400 truncate">/{shopSlug}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="neutral" className="hidden sm:inline-flex capitalize">
              {activeSection === "calls" ? "Call Summaries" : activeSection}
            </Badge>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setMobileAiOpen(true)}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AI Assistant</span>
            </Button>
          </div>
        </div>

        {alertBanner}

        <main className="flex-1 p-4 sm:p-6 space-y-6">
          <TodayKpiBar
            todayBookingsCount={todayBookingsCount}
            periodBookingsTotal={periodBookingsTotal}
            bookingsDeltaPercent={bookingsDeltaPercent}
            estimatedRevenueCents={estimatedRevenueCents}
            completedCount={completedCount}
            noShowRate={noShowRate}
            noShowCount={noShowCount}
            activeStaffCount={activeStaffCount}
            pendingTimeOffCount={pendingTimeOffCount}
            demoBanner={demoBanner}
          />

          <div className="min-w-0">{children}</div>
        </main>
      </div>

      <AiAssistantPanel
        messages={messages}
        inputValue={inputValue}
        onInputChange={onInputChange}
        onSendMessage={onSendMessage}
        chatLoading={chatLoading}
        quickActions={quickActions}
        suggestedChips={suggestedChips}
        onChipClick={onChipClick}
        bottomRef={bottomRef}
        askContent={askContent}
        activeTab={assistantTab}
        onTabChange={onAssistantTabChange}
        mobileOpen={mobileAiOpen}
        onCloseMobile={() => setMobileAiOpen(false)}
      />
    </div>
  );
}

export default OwnerWorkspaceShell;
