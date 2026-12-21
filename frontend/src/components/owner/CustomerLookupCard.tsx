"use client";

import React from "react";
import {
  AlertCircle,
  Calendar,
  MessageSquare,
  Phone,
  Search,
  Sparkles,
  User,
} from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui";
import type { CustomerProfile } from "@/lib/owner-types";
import {
  formatDateInTimeZone,
  formatTimeInTimeZone,
  getTimeZoneShortLabel,
  normalizeTimeZone,
} from "@/lib/timezone";

export interface CustomerQuickPreset {
  label: string;
  identity: string;
}

interface CustomerLookupCardProps {
  identity: string;
  loading: boolean;
  error: string | null;
  profile: CustomerProfile | null;
  shopTimezone?: string;
  quickLookupPresets?: readonly CustomerQuickPreset[];
  onIdentityChange: (value: string) => void;
  onSearch: (overrideIdentity?: string) => void;
}

export function CustomerLookupCard({
  identity,
  loading,
  error,
  profile,
  shopTimezone,
  quickLookupPresets,
  onIdentityChange,
  onSearch,
}: CustomerLookupCardProps) {
  const activeTimeZone = normalizeTimeZone(shopTimezone);
  const tzLabel = getTimeZoneShortLabel(activeTimeZone);
  const timeline = Array.isArray(profile?.timeline) ? profile.timeline : [];

  return (
    <Card className="p-6 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-50 mb-1 flex items-center gap-2">
          <Search className="w-4 h-4 text-indigo-300" aria-hidden="true" />
          <span>Customer Lookup &amp; Timeline</span>
        </h2>
        <p className="text-xs text-slate-400">
          Unified profile merging web chat bookings and voice IVR call summaries ({tzLabel}).
        </p>
      </div>

      <div className="flex gap-2">
        <div className="flex-1 min-w-0">
          <Input
            type="text"
            value={identity}
            onChange={(e) => onIdentityChange(e.target.value)}
            placeholder="Email or phone number"
            aria-label="Customer email or phone lookup"
            onKeyDown={(e) => e.key === "Enter" && onSearch()}
          />
        </div>
        <Button
          type="button"
          variant="primary"
          size="md"
          onClick={() => onSearch()}
          disabled={!identity.trim() || loading}
          loading={loading}
        >
          <Search className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Search</span>
        </Button>
      </div>

      {quickLookupPresets && quickLookupPresets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-400 mr-1">
            Quick lookup:
          </span>
          {quickLookupPresets.map((preset) => {
            const isSelected =
              identity.trim().toLowerCase() === preset.identity.toLowerCase();
            return (
              <button
                key={preset.identity}
                type="button"
                onClick={() => {
                  onIdentityChange(preset.identity);
                  onSearch(preset.identity);
                }}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-indigo-500/20 text-indigo-200 border-indigo-400/60"
                    : "bg-[#182034] text-slate-300 border-slate-700/80 hover:text-slate-50 hover:border-indigo-400/40"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-rose-300 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      {profile && (
        <div className="space-y-4">
          {/* Customer Summary Header */}
          <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-700/80">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-50 truncate">
                    {profile.name || profile.email || profile.phone || "Guest"}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {[profile.email, profile.phone].filter(Boolean).join(" · ") ||
                      "No contact on file"}
                  </p>
                </div>
              </div>
              {profile.preferred_stylist && (
                <Badge variant="accent">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  Prefers {profile.preferred_stylist}
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block">Visits</span>
                <span className="text-sm font-semibold text-slate-50 tabular-nums mt-0.5 block">
                  {profile.total_bookings}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Total Spend</span>
                <span className="text-sm font-semibold text-indigo-300 tabular-nums mt-0.5 block">
                  ${(profile.total_spend_cents / 100).toFixed(2)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Avg Ticket</span>
                <span className="text-sm font-semibold text-slate-50 tabular-nums mt-0.5 block">
                  ${(profile.average_spend_cents / 100).toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          {/* Unified Cross-Channel Timeline */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Cross-Channel Timeline
              </p>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {timeline.length} interaction{timeline.length === 1 ? "" : "s"}
              </span>
            </div>

            {timeline.length === 0 ? (
              <div className="rounded-xl p-4 bg-[#090d16] border border-slate-800/90 text-xs text-slate-400 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-300 shrink-0" aria-hidden="true" />
                <span>
                  Last service: {profile.last_service || "—"}
                  {profile.last_booking_at
                    ? ` · ${formatDateInTimeZone(
                        profile.last_booking_at,
                        activeTimeZone,
                        { month: "short", day: "numeric", year: "numeric" }
                      )}`
                    : ""}
                </span>
              </div>
            ) : (
              <ol className="relative space-y-2.5 before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-px before:bg-slate-800">
                {timeline.map((item) => {
                  const isVoice = item.channel === "voice_ivr";
                  const dateLabel = formatDateInTimeZone(
                    item.timestamp_utc,
                    activeTimeZone,
                    { month: "short", day: "numeric" }
                  );
                  const timeLabel = formatTimeInTimeZone(
                    item.timestamp_utc,
                    activeTimeZone
                  );
                  return (
                    <li key={item.id} className="relative pl-9">
                      <span
                        aria-hidden="true"
                        className={`absolute left-1.5 top-3 w-4 h-4 rounded-full border flex items-center justify-center ${
                          isVoice
                            ? "bg-indigo-500/20 border-indigo-400/60 text-indigo-300"
                            : "bg-emerald-500/20 border-emerald-400/60 text-emerald-300"
                        }`}
                      >
                        {isVoice ? (
                          <Phone className="w-2.5 h-2.5" />
                        ) : (
                          <MessageSquare className="w-2.5 h-2.5" />
                        )}
                      </span>
                      <div className="rounded-xl p-3 bg-[#090d16] border border-slate-800/90 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={isVoice ? "accent" : "success"}>
                              {isVoice ? "Voice IVR" : "Web Chat"}
                            </Badge>
                            <span className="text-xs font-medium text-slate-50">
                              {item.title}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {dateLabel} · {timeLabel} {tzLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">{item.subtitle}</p>
                        {item.notes && (
                          <p className="text-[11px] text-slate-400 italic">
                            &ldquo;{item.notes}&rdquo;
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

export default CustomerLookupCard;
