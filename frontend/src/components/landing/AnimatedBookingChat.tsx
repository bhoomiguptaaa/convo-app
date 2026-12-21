"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CalendarCheck,
  Car,
  CheckCircle2,
  Clock,
  MapPin,
  RotateCcw,
  Scissors,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui";

export type DemoVertical = "salon" | "cab";

interface ChatTranscriptMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface ConfirmedBookingSummary {
  title: string;
  subtitle: string;
  timeLabel: string;
  price: string;
  lockLabel: string;
}

interface VerticalTranscript {
  headerTitle: string;
  headerSubtitle: string;
  messages: readonly ChatTranscriptMessage[];
  confirmed: ConfirmedBookingSummary;
}

const TRANSCRIPTS: Record<DemoVertical, VerticalTranscript> = {
  salon: {
    headerTitle: "Atelier Hair Studio",
    headerSubtitle: "AI Receptionist · EST",
    messages: [
      {
        id: "salon-1",
        role: "user",
        text: "Hi! Do you have a Signature Haircut with Sofia this Thursday morning?",
      },
      {
        id: "salon-2",
        role: "assistant",
        text: "Sofia Chen is open Thursday at 10:00 AM and 11:30 AM EST. Signature Haircut is 45 min ($55). Should I hold 10:00 AM?",
      },
      {
        id: "salon-3",
        role: "user",
        text: "10:00 AM EST works cleanly — book that under Maya Patel.",
      },
      {
        id: "salon-4",
        role: "assistant",
        text: "Locked 10:00 AM EST with Sofia Chen via calendar row lock. Your appointment is confirmed below.",
      },
    ],
    confirmed: {
      title: "Signature Haircut",
      subtitle: "Stylist: Sofia Chen · Maya Patel",
      timeLabel: "Thu, 10:00 AM EST",
      price: "$55.00",
      lockLabel: "Slot locked · America/New_York",
    },
  },
  cab: {
    headerTitle: "Metro Cab",
    headerSubtitle: "AI Dispatch · EST",
    messages: [
      {
        id: "cab-1",
        role: "user",
        text: "Need an Executive SUV from Midtown Terminal to JFK Airport Thursday at 10 AM.",
      },
      {
        id: "cab-2",
        role: "assistant",
        text: "Route is 18.4 mi (~38 min). Executive SUV fare is $78.00 total. Confirm pickup for Thu, 10:00 AM EST?",
      },
      {
        id: "cab-3",
        role: "user",
        text: "Yes, confirm pickup for Alex Rivera.",
      },
      {
        id: "cab-4",
        role: "assistant",
        text: "Driver assigned and 10:00 AM EST pickup window locked at Midtown Terminal.",
      },
    ],
    confirmed: {
      title: "Executive SUV Dispatch",
      subtitle: "Midtown Terminal → JFK Airport",
      timeLabel: "Thu, 10:00 AM EST",
      price: "$78.00",
      lockLabel: "Dispatched · America/New_York",
    },
  },
};

const STEP_DELAYS_MS = [350, 950, 1200, 1050, 950] as const;
const TYPING_DURATION_MS = 600;
const LOOP_PAUSE_MS = 3800;

interface AnimatedBookingChatProps {
  vertical: DemoVertical;
}

export function AnimatedBookingChat({ vertical }: AnimatedBookingChatProps) {
  const transcript = TRANSCRIPTS[vertical];
  const [visibleSteps, setVisibleSteps] = useState(1);
  const [isTyping, setIsTyping] = useState(false);
  const [cycle, setCycle] = useState(0);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    clearTimers();

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      const doneTimer = window.setTimeout(() => {
        setIsTyping(false);
        setVisibleSteps(5);
      }, 0);
      timersRef.current.push(doneTimer);
      return clearTimers;
    }

    const schedule = (delay: number, fn: () => void) => {
      const id = window.setTimeout(fn, delay);
      timersRef.current.push(id);
    };

    let elapsed = STEP_DELAYS_MS[0];

    // Step 1: Customer asks
    schedule(0, () => {
      setVisibleSteps(1);
      setIsTyping(false);
    });

    // Step 2: Typing indicator -> Assistant reply 1
    schedule(elapsed, () => setIsTyping(true));
    elapsed += TYPING_DURATION_MS;
    schedule(elapsed, () => {
      setIsTyping(false);
      setVisibleSteps(2);
    });

    // Step 3: Customer confirms details
    elapsed += STEP_DELAYS_MS[1];
    schedule(elapsed, () => {
      setVisibleSteps(3);
    });

    // Step 4: Typing indicator -> Assistant confirmation message
    elapsed += STEP_DELAYS_MS[2];
    schedule(elapsed, () => setIsTyping(true));
    elapsed += TYPING_DURATION_MS;
    schedule(elapsed, () => {
      setIsTyping(false);
      setVisibleSteps(4);
    });

    // Step 5: Confirmed booking card
    elapsed += STEP_DELAYS_MS[3];
    schedule(elapsed, () => {
      setVisibleSteps(5);
    });

    // Auto-loop smoothly
    elapsed += STEP_DELAYS_MS[4] + LOOP_PAUSE_MS;
    schedule(elapsed, () => {
      setCycle((prev) => prev + 1);
    });

    return clearTimers;
  }, [vertical, cycle]);

  const handleReplay = () => {
    setVisibleSteps(1);
    setIsTyping(false);
    setCycle((prev) => prev + 1);
  };

  const shownMessages = transcript.messages.slice(0, Math.min(visibleSteps, 4));
  const showConfirmationCard = visibleSteps >= 5;

  return (
    <div
      aria-label={`${transcript.headerTitle} animated booking preview`}
      className="rounded-2xl bg-[#111726] border border-slate-800/90 shadow-2xl overflow-hidden flex flex-col min-h-[468px]"
    >
      {/* Window Top Chrome */}
      <div className="px-4 py-3.5 bg-[#182034] border-b border-slate-800/90 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0">
            {vertical === "salon" ? (
              <Scissors className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Car className="w-4 h-4" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-50 truncate">
              {transcript.headerTitle}
            </p>
            <p className="text-xs text-slate-400 truncate">
              {transcript.headerSubtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-medium text-emerald-300">
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"
            />
            Live
          </span>
        </div>
      </div>

      {/* Chat Transcript Body */}
      <div className="flex-1 p-4 space-y-3 overflow-hidden flex flex-col justify-start">
        {shownMessages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${
              msg.role === "user" ? "justify-end" : "justify-start"
            } animate-fadeIn`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed ${
                msg.role === "user"
                  ? "bg-indigo-500 text-white rounded-br-sm"
                  : "bg-[#182034] border border-slate-700/80 text-slate-200 rounded-bl-sm"
              }`}
            >
              {msg.role === "assistant" && (
                <div className="flex items-center gap-1.5 mb-1 text-[11px] font-medium text-indigo-300">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>Convo AI</span>
                </div>
              )}
              <p>{msg.text}</p>
            </div>
          </div>
        ))}

        {isTyping && (
          <div className="flex justify-start animate-fadeIn" aria-label="AI typing">
            <div className="bg-[#182034] border border-slate-700/80 rounded-2xl rounded-bl-sm px-3.5 py-2.5 inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" />
              <span
                className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce"
                style={{ animationDelay: "120ms" }}
              />
              <span
                className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce"
                style={{ animationDelay: "240ms" }}
              />
            </div>
          </div>
        )}

        {showConfirmationCard && (
          <div className="pt-1 animate-scaleIn">
            <div className="rounded-xl bg-[#182034] border border-indigo-500/35 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarCheck
                    className="w-4 h-4 text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold text-slate-50 truncate">
                    {transcript.confirmed.title}
                  </span>
                </div>
                <Badge variant="success">
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                  Confirmed
                </Badge>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                  {transcript.confirmed.subtitle}
                </span>
                <span className="font-semibold text-slate-50 tabular-nums">
                  {transcript.confirmed.price}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-700/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-indigo-300 font-medium">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {transcript.confirmed.timeLabel}
                </span>
                <span className="text-slate-400 font-mono text-[11px]">
                  {transcript.confirmed.lockLabel}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Status Footer */}
      <div className="px-4 py-2.5 bg-[#090d16]/70 border-t border-slate-800/90 flex items-center justify-between text-xs text-slate-400">
        <span className="tabular-nums">Step {visibleSteps} of 5 · Simulated flow</span>
        <button
          type="button"
          onClick={handleReplay}
          className="inline-flex items-center gap-1 text-slate-300 hover:text-slate-50 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          Replay
        </button>
      </div>
    </div>
  );
}

export default AnimatedBookingChat;
