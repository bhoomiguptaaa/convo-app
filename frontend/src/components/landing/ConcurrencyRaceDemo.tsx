"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Database,
  Lock,
  Play,
  RotateCcw,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";

type RacePhase = "idle" | "sending" | "locking" | "resolved";

const RACE_REQUESTS = [
  { id: 1, label: "Req #1", client: "Maya Lin", channel: "Web Chat", winner: true },
  { id: 2, label: "Req #2", client: "Liam Carter", channel: "Web Chat", winner: false },
  { id: 3, label: "Req #3", client: "Chloe Bennett", channel: "Voice IVR", winner: false },
  { id: 4, label: "Req #4", client: "Noah Alvarez", channel: "Custom GPT", winner: false },
  { id: 5, label: "Req #5", client: "Harper Diaz", channel: "Web Chat", winner: false },
] as const;

export function ConcurrencyRaceDemo() {
  const [phase, setPhase] = useState<RacePhase>("idle");
  const [runCount, setRunCount] = useState(0);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const clearTimers = () => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const handleRunRace = () => {
    clearTimers();
    setRunCount((prev) => prev + 1);

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      setPhase("resolved");
      return;
    }

    setPhase("sending");
    timersRef.current.push(
      setTimeout(() => {
        setPhase("locking");
      }, 320),
      setTimeout(() => {
        setPhase("resolved");
      }, 920)
    );
  };

  const handleReset = () => {
    clearTimers();
    setPhase("idle");
  };

  const isRunning = phase === "sending" || phase === "locking";

  const statusAnnouncement =
    phase === "idle"
      ? "Simulator ready to test 5 concurrent booking requests."
      : phase === "sending"
        ? "Sending 5 parallel POST /s/atelier-studio/bookings requests for Thu 10:00 AM EST."
        : phase === "locking"
          ? "Req #1 acquired SELECT ... FOR UPDATE row lock on stylist Elena Rostova; 4 requests serialized behind lock."
          : "Race resolved: 1 booking created (201 Created), 4 rejected (409 Conflict via SQLSTATE 23P01 and no_overlapping_active_bookings). Zero double bookings.";

  return (
    <Card className="p-6 sm:p-8 space-y-6">
      {/* Header + Honest Framing Badge */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              Concurrency Stress Lab
            </Badge>
            <Badge variant="neutral">
              Simulated · mirrors Backend/tests/test_phase7_concurrency.py
            </Badge>
          </div>
          <h3 className="text-lg sm:text-xl font-semibold text-slate-50">
            5x Concurrent Booking Race on the Same Slot
          </h3>
          <p className="text-sm text-slate-300 max-w-2xl">
            Watch five simultaneous requests compete for{" "}
            <span className="font-medium text-slate-100">
              Thu, 10:00 AM EST · Elena Rostova · Signature Haircut
            </span>
            . Row-level <code className="font-mono text-indigo-300">SELECT ... FOR UPDATE</code>{" "}
            locking and PostgreSQL{" "}
            <code className="font-mono text-indigo-300">btree_gist</code>{" "}
            exclusion guarantee a single winner and deterministic HTTP{" "}
            <span className="font-mono text-slate-100">409 Conflict</span> responses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={handleRunRace}
            disabled={isRunning}
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>
              {isRunning
                ? "Running race..."
                : runCount > 0
                  ? "Re-run 5x Concurrent Booking Race"
                  : "Run 5x Concurrent Booking Race"}
            </span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={handleReset}
            disabled={phase === "idle"}
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Reset</span>
          </Button>
        </div>
      </div>

      {/* Request Metadata Bar */}
      <div className="rounded-xl bg-[#090d16] border border-slate-800/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 font-mono text-slate-200">
          <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-semibold">
            POST
          </span>
          <span>/s/atelier-studio/bookings</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
            <code className="font-mono text-slate-200">stylists.id FOR UPDATE</code>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
            <code className="font-mono text-slate-200">no_overlapping_active_bookings</code>
          </span>
        </div>
      </div>

      {/* 5 Parallel Lanes */}
      <div className="space-y-2.5">
        {RACE_REQUESTS.map((req) => {
          const isWinner = req.winner;

          let statusLabel = "Waiting to dispatch";
          let statusDetail = "Ready for parallel asyncio.gather batch";
          let badgeVariant: "neutral" | "accent" | "warning" | "success" | "danger" =
            "neutral";
          let badgeText = "IDLE";
          let rowBorder = "border-slate-800/90 bg-[#090d16]";
          let barWidth = "w-0";
          let barColor = "bg-indigo-500";

          if (phase === "sending") {
            statusLabel = "Concurrent TX opened";
            statusDetail = "Acquiring asyncpg connection & checking active holds";
            badgeVariant = "accent";
            badgeText = "IN FLIGHT";
            rowBorder = "border-indigo-500/35 bg-[#182034]/60";
            barWidth = "w-1/2";
            barColor = "bg-indigo-400";
          } else if (phase === "locking") {
            if (isWinner) {
              statusLabel = "SELECT ... FOR UPDATE acquired";
              statusDetail = "Holding row lock on Elena Rostova · inserting booking row";
              badgeVariant = "accent";
              badgeText = "LOCK OWNER";
              rowBorder = "border-indigo-400/50 bg-indigo-500/10";
              barWidth = "w-5/6";
              barColor = "bg-indigo-400";
            } else {
              statusLabel = "Blocked behind row lock";
              statusDetail = "Waiting on stylists.id lock before overlap check";
              badgeVariant = "warning";
              badgeText = "QUEUED";
              rowBorder = "border-amber-500/30 bg-[#182034]/60";
              barWidth = "w-2/3";
              barColor = "bg-amber-400";
            }
          } else if (phase === "resolved") {
            if (isWinner) {
              statusLabel = "COMMIT · Slot locked & confirmed";
              statusDetail = "tstzrange written to bookings without conflict";
              badgeVariant = "success";
              badgeText = "201 Created";
              rowBorder = "border-emerald-500/40 bg-emerald-500/10";
              barWidth = "w-full";
              barColor = "bg-emerald-400";
            } else {
              statusLabel = "Rejected before commit (SQLSTATE 23P01)";
              statusDetail = "Blocked by no_overlapping_active_bookings (btree_gist)";
              badgeVariant = "danger";
              badgeText = "409 Conflict";
              rowBorder = "border-rose-500/35 bg-rose-500/10";
              barWidth = "w-full";
              barColor = "bg-rose-400";
            }
          }

          return (
            <div
              key={req.id}
              className={`rounded-xl border px-4 py-3 transition-colors ${rowBorder}`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs font-semibold px-2 py-1 rounded-lg bg-[#111726] border border-slate-700/80 text-slate-100 shrink-0">
                    {req.label}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-50">
                        {req.client}
                      </span>
                      <span className="text-xs text-slate-400">
                        · {req.channel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 truncate">{statusLabel}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                  <span className="text-xs text-slate-400 font-mono">
                    {statusDetail}
                  </span>
                  <Badge variant={badgeVariant}>{badgeText}</Badge>
                </div>
              </div>

              <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barWidth} ${barColor}`}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Status + SQL Constraint Guarantee Footer */}
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl bg-[#090d16] border border-slate-800/90 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 text-sm">
          {phase === "resolved" ? (
            <CheckCircle2
              className="w-4 h-4 text-emerald-300 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <ShieldAlert
              className="w-4 h-4 text-indigo-300 shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="text-slate-200">{statusAnnouncement}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {phase === "resolved" ? (
            <>
              <Badge variant="success">1 × 201 Created</Badge>
              <Badge variant="danger">4 × 409 Conflict</Badge>
              <Badge variant="accent">0 Double Bookings</Badge>
            </>
          ) : (
            <code className="text-[11px] font-mono text-slate-300 bg-[#111726] border border-slate-800/90 px-2.5 py-1 rounded-lg">
              EXCLUDE USING gist (shop_id WITH =, stylist_id WITH =, tstzrange(start_at_utc, end_at_utc, &apos;[)&apos;) WITH &amp;&amp;)
            </code>
          )}
        </div>
      </div>
    </Card>
  );
}

export default ConcurrencyRaceDemo;
