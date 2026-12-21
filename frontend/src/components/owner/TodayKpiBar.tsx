"use client";

import React from "react";
import { Calendar, Clock, DollarSign, Users } from "lucide-react";
import { KpiCard } from "@/components/ui";
import { formatMoney } from "@/lib/owner-utils";

interface TodayKpiBarProps {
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
}

export function TodayKpiBar({
  todayBookingsCount,
  periodBookingsTotal,
  bookingsDeltaPercent = 0,
  estimatedRevenueCents,
  completedCount,
  noShowRate,
  noShowCount,
  activeStaffCount,
  pendingTimeOffCount,
  demoBanner,
}: TodayKpiBarProps) {
  const deltaText =
    bookingsDeltaPercent !== 0
      ? `${bookingsDeltaPercent > 0 ? "+" : ""}${bookingsDeltaPercent.toFixed(1)}%`
      : undefined;

  return (
    <div className="space-y-4">
      {demoBanner}

      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Today&apos;s Numbers
          </h2>
          <span className="text-xs text-slate-400">Shop timezone aligned</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <KpiCard
            label="Today's Bookings"
            value={todayBookingsCount}
            icon={<Calendar className="w-4 h-4" aria-hidden="true" />}
            delta={deltaText}
            deltaVariant={
              bookingsDeltaPercent > 0
                ? "success"
                : bookingsDeltaPercent < 0
                  ? "danger"
                  : "neutral"
            }
            hint={`${periodBookingsTotal} in selected range`}
          />
          <KpiCard
            label="Est. Revenue"
            value={formatMoney(estimatedRevenueCents)}
            icon={<DollarSign className="w-4 h-4" aria-hidden="true" />}
            hint={`${completedCount} completed appointments`}
          />
          <KpiCard
            label="No-Show Rate"
            value={`${noShowRate.toFixed(1)}%`}
            icon={<Clock className="w-4 h-4" aria-hidden="true" />}
            delta={noShowRate > 15 ? "Elevated" : "Healthy"}
            deltaVariant={noShowRate > 15 ? "danger" : "success"}
            hint={`${noShowCount} no-shows logged`}
          />
          <KpiCard
            label="Active Staff"
            value={activeStaffCount}
            icon={<Users className="w-4 h-4" aria-hidden="true" />}
            delta={
              pendingTimeOffCount > 0
                ? `${pendingTimeOffCount} time-off pending`
                : "No pending requests"
            }
            deltaVariant={pendingTimeOffCount > 0 ? "warning" : "neutral"}
          />
        </div>
      </div>
    </div>
  );
}

export default TodayKpiBar;
