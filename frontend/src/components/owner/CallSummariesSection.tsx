"use client";

import React from "react";
import {
  Calendar,
  ChevronRight,
  Clock,
  Phone,
  Scissors,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui";
import type { CallSummary } from "@/hooks/useOwnerCallSummaries";
import { formatTimeLabel } from "@/lib/owner-utils";
import {
  formatDateTimeInTimeZone,
  getTimeZoneShortLabel,
  normalizeTimeZone,
} from "@/lib/timezone";

interface CallSummariesSectionProps {
  summaries: CallSummary[];
  loading: boolean;
  expanded: boolean;
  shopTimezone?: string;
  onToggleExpanded: () => void;
  onRefresh: () => void;
}

export function CallSummariesSection({
  summaries,
  loading,
  expanded,
  shopTimezone,
  onToggleExpanded,
  onRefresh,
}: CallSummariesSectionProps) {
  const safeSummaries = Array.isArray(summaries) ? summaries : [];
  const activeTimeZone = normalizeTimeZone(shopTimezone);
  const tzLabel = getTimeZoneShortLabel(activeTimeZone);

  const formatApptTime = (rawTime: string) =>
    /^\d{2}:\d{2}(:\d{2})?$/.test(rawTime.trim())
      ? `${formatTimeLabel(rawTime.trim().slice(0, 5))} ${tzLabel}`
      : rawTime;

  return (
    <div className="bg-[#111726] border border-slate-800/90 rounded-2xl p-5">
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        className="flex items-center justify-between w-full text-left group cursor-pointer"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
            <Phone className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-50">
              Recent Call Summaries
            </h3>
            <p className="text-xs text-slate-400">
              Voice IVR transcripts for owner review
            </p>
          </div>
        </div>
        <span
          className={`text-slate-400 group-hover:text-slate-50 transition-transform ${
            expanded ? "rotate-90" : ""
          }`}
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </span>
      </button>

      {expanded && (
        <div className="mt-4 space-y-3 max-h-96 overflow-y-auto scrollbar-hide">
          {loading && (
            <div className="text-xs text-slate-300 flex items-center gap-2">
              <div className="spinner w-4 h-4" aria-hidden="true" />
              <span>Loading call summaries...</span>
            </div>
          )}

          {!loading && safeSummaries.length === 0 && (
            <div className="text-xs text-slate-400 py-2">
              No call summaries yet.
            </div>
          )}

          {safeSummaries.map((summary) => {
            const statusNorm = String(summary.booking_status ?? "").toLowerCase();
            return (
              <div
                key={summary.id}
                className="rounded-xl p-3.5 bg-[#182034] border border-slate-700/80"
              >
                <div className="flex justify-between items-start gap-2 mb-2">
                  <div>
                    <span className="text-sm font-medium text-slate-50">
                      {summary.customer_name || "Unknown Caller"}
                    </span>
                    <span className="text-xs text-slate-400 ml-2">
                      {summary.customer_phone}
                    </span>
                  </div>
                  <Badge
                    variant={
                      statusNorm === "confirmed"
                        ? "success"
                        : statusNorm === "follow_up"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {statusNorm === "confirmed"
                      ? "Confirmed"
                      : statusNorm === "follow_up"
                        ? "Follow-up"
                        : "Not booked"}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
                  {summary.service && (
                    <div className="flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                      <span>{summary.service}</span>
                    </div>
                  )}
                  {summary.stylist && (
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                      <span>{summary.stylist}</span>
                    </div>
                  )}
                  {summary.appointment_date && (
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                      <span>{summary.appointment_date}</span>
                    </div>
                  )}
                  {summary.appointment_time && (
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                      <span>{formatApptTime(summary.appointment_time)}</span>
                    </div>
                  )}
                </div>

                {summary.key_notes && (
                  <p className="mt-2 text-xs text-slate-300 italic">
                    {summary.key_notes}
                  </p>
                )}

                <p className="mt-2 text-xs text-slate-400">
                  Logged {formatDateTimeInTimeZone(summary.created_at, activeTimeZone)}{" "}
                  {tzLabel}
                </p>
              </div>
            );
          })}

          {safeSummaries.length > 0 && (
            <button
              type="button"
              onClick={onRefresh}
              className="text-xs font-medium text-indigo-300 hover:text-indigo-200 transition-colors cursor-pointer"
            >
              Refresh summaries
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default CallSummariesSection;
