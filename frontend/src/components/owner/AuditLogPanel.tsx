"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  MessageSquare,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import type { AuditLogActorType, AuditLogAction, AuditLogEvent } from "@/lib/owner-types";
import {
  formatDateInTimeZone,
  formatTimeInTimeZone,
  getTimeZoneShortLabel,
  normalizeTimeZone,
} from "@/lib/timezone";

interface AuditLogPanelProps {
  events: AuditLogEvent[];
  loading?: boolean;
  error?: string | null;
  shopTimezone?: string;
  onRefresh?: () => void;
}

type ActorFilter = "all" | AuditLogActorType;

const FILTER_OPTIONS: ReadonlyArray<{ id: ActorFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "voice_ivr", label: "Voice IVR" },
  { id: "guest_chat", label: "Guest Chat" },
  { id: "staff_pin", label: "Staff" },
  { id: "owner", label: "Owner" },
];

const ACTOR_LABELS: Record<AuditLogActorType, string> = {
  voice_ivr: "Voice IVR",
  guest_chat: "Guest Chat",
  staff_pin: "Staff",
  owner: "Owner",
};

const ACTION_VARIANT: Record<
  AuditLogAction,
  "success" | "warning" | "danger" | "accent"
> = {
  BOOKING_CONFIRMED: "success",
  BOOKING_HOLD: "warning",
  BOOKING_CANCELLED: "danger",
  VOICE_CALL_LOGGED: "accent",
  TIME_OFF_REQUESTED: "warning",
  TIME_OFF_APPROVED: "success",
  TIME_OFF_DENIED: "danger",
};

function ActorIcon({ actorType }: { actorType: AuditLogActorType }) {
  if (actorType === "voice_ivr") {
    return <Phone className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />;
  }
  if (actorType === "guest_chat") {
    return <MessageSquare className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />;
  }
  if (actorType === "staff_pin") {
    return <UserCheck className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />;
  }
  return <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />;
}

export function AuditLogPanel({
  events,
  loading = false,
  error = null,
  shopTimezone,
  onRefresh,
}: AuditLogPanelProps) {
  const [filter, setFilter] = useState<ActorFilter>("all");
  const activeTimeZone = normalizeTimeZone(shopTimezone);
  const tzLabel = getTimeZoneShortLabel(activeTimeZone);

  const safeEvents = useMemo(
    () => (Array.isArray(events) ? events : []),
    [events]
  );

  const filteredEvents = useMemo(() => {
    if (filter === "all") return safeEvents;
    return safeEvents.filter((event) => event.actor_type === filter);
  }, [safeEvents, filter]);

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-300" aria-hidden="true" />
            <span>Owner Activity &amp; Audit Log</span>
            <Badge variant="neutral">{filteredEvents.length}</Badge>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Chronological tenant activity derived from bookings, voice IVR calls, and staff requests ({tzLabel} · UTC reference).
          </p>
        </div>

        {onRefresh && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onRefresh}
            loading={loading}
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        )}
      </div>

      {/* Actor Filter Pills */}
      <div
        role="group"
        aria-label="Filter audit events by actor"
        className="flex flex-wrap items-center gap-2"
      >
        {FILTER_OPTIONS.map((option) => {
          const active = filter === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                active
                  ? "bg-indigo-500 text-white border-indigo-400"
                  : "bg-[#182034] text-slate-300 border-slate-700/80 hover:text-slate-50 hover:border-slate-600"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl p-3 bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300"
        >
          {error}
        </div>
      )}

      {loading && safeEvents.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">
          Loading audit trail...
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="rounded-xl p-8 bg-[#090d16] border border-slate-800/90 text-center text-xs text-slate-400">
          No activity recorded for this filter yet.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filteredEvents.map((event) => {
            const localDate = formatDateInTimeZone(
              event.timestamp_utc,
              activeTimeZone,
              { month: "short", day: "numeric" }
            );
            const localTime = formatTimeInTimeZone(
              event.timestamp_utc,
              activeTimeZone
            );
            const compactUtc = event.timestamp_utc.replace("T", " ").slice(0, 19) + "Z";

            return (
              <li
                key={event.id}
                className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={ACTION_VARIANT[event.action]}>
                      {event.action}
                    </Badge>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                      <ActorIcon actorType={event.actor_type} />
                      <span>{ACTOR_LABELS[event.actor_type]}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-100">{event.actor_label}</span>
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                    {event.summary}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400">
                    {event.entity_type} #{event.entity_id.slice(0, 12)}
                  </p>
                </div>

                <div
                  title={`UTC: ${event.timestamp_utc}`}
                  className="text-left sm:text-right shrink-0 space-y-0.5"
                >
                  <p className="text-xs font-medium text-slate-100 tabular-nums">
                    {localDate} · {localTime} {tzLabel}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {compactUtc}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export default AuditLogPanel;
