"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Calendar,
  CheckCircle2,
  Cpu,
  FileText,
  Lock,
  Pause,
  Phone,
  PhoneCall,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import {
  buildIcsContent,
  downloadIcsFile,
  parseBookingDateTime,
} from "@/lib/ics";
import { addDaysToDateString, getDateInTimeZone } from "@/lib/timezone";

export type VoiceStageId =
  | "GET_IDENTITY"
  | "GET_SERVICE"
  | "GET_DATE"
  | "GET_TIME_AND_STYLIST"
  | "HOLD_SLOT"
  | "CONFIRM"
  | "DONE";

interface FsmStageMeta {
  id: VoiceStageId;
  label: string;
  handler: string;
}

const VOICE_FSM_STAGES: readonly FsmStageMeta[] = [
  { id: "GET_IDENTITY", label: "1. Identity & Phone Verify", handler: "handle_get_identity" },
  { id: "GET_SERVICE", label: "2. Fuzzy Service Match", handler: "fuzzy_match_service" },
  { id: "GET_DATE", label: "3. Shop-TZ Date Parse", handler: "extract_date_from_speech" },
  { id: "GET_TIME_AND_STYLIST", label: "4. Time & Stylist Filter", handler: "handle_get_time_and_stylist" },
  { id: "HOLD_SLOT", label: "5. SELECT ... FOR UPDATE Hold", handler: "handle_hold_slot" },
  { id: "CONFIRM", label: "6. Confirm Reservation", handler: "handle_confirm" },
  { id: "DONE", label: "7. Hangup + Async Summary", handler: "build_say_hangup_with_summary" },
] as const;

interface TranscriptLine {
  speaker: "Agent" | "Caller";
  text: string;
  highlight?: string;
}

interface SimulatorStep {
  stage: VoiceStageId;
  stageIndex: number;
  headline: string;
  latencyLabel: string;
  twimlAction: string;
  callerLine?: TranscriptLine;
  agentLine: TranscriptLine;
  entities: Array<{ key: string; value: string }>;
  matcherNote?: string;
}

function getNextThursdayDateStr(): string {
  const todayStr = getDateInTimeZone("America/New_York");
  for (let offset = 1; offset <= 7; offset += 1) {
    const candidate = addDaysToDateString(todayStr, offset);
    const [y, m, d] = candidate.split("-").map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d, 12, 0)).getUTCDay();
    if (weekday === 4) {
      return candidate;
    }
  }
  return addDaysToDateString(todayStr, 3);
}

const WAVEFORM_BAR_HEIGHTS = [32, 68, 48, 88, 60, 96, 52, 82, 42, 74, 58, 36];

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function VoiceIvrSimulator() {
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const targetDateStr = useMemo(() => getNextThursdayDateStr(), []);

  const steps: SimulatorStep[] = useMemo(
    () => [
      {
        stage: "GET_IDENTITY",
        stageIndex: 0,
        headline: "Twilio POST /voice answered for atelier-studio",
        latencyLabel: "11 ms · 0 LLM calls",
        twimlAction: '<Gather input="speech" action="/twilio/gather" voice="Polly.Joanna">',
        agentLine: {
          speaker: "Agent",
          text: "Hi, thanks for calling Atelier Hair Studio! I can help you book an appointment. What's your name and phone number?",
        },
        entities: [
          { key: "shop_id", value: "2 (resolved via Twilio To)" },
          { key: "stage", value: "Stage.GET_IDENTITY" },
        ],
      },
      {
        stage: "GET_IDENTITY",
        stageIndex: 0,
        headline: "Identity captured & pending phone verified",
        latencyLabel: "14 ms · 0 LLM calls",
        twimlAction: "handle_get_identity -> update_session(customer_phone)",
        callerLine: {
          speaker: "Caller",
          text: "Hi, it's Maya Lin, 555-019-1001 — yes, that's right.",
        },
        agentLine: {
          speaker: "Agent",
          text: "Great, Maya Lin! What service would you like to book today?",
        },
        entities: [
          { key: "customer_name", value: "Maya Lin" },
          { key: "customer_phone", value: "+15550191001" },
          { key: "next_stage", value: "Stage.GET_SERVICE" },
        ],
      },
      {
        stage: "GET_SERVICE",
        stageIndex: 1,
        headline: "Noisy speech stripped -> fuzzy_match_service() matched",
        latencyLabel: "17 ms · 0 LLM calls",
        twimlAction: "fuzzy_match_service(speech, services) -> score 260 >= 30",
        callerLine: {
          speaker: "Caller",
          text: "Uh yeah, balayage and gloss please, with Elena if she's free.",
          highlight: "balayage and gloss",
        },
        agentLine: {
          speaker: "Agent",
          text: "Perfect! I've got you down for a Balayage & Gloss. What day works for you?",
        },
        entities: [
          { key: "service_id", value: "2 · Balayage & Gloss (150m · $240)" },
          { key: "gender_guard", value: "passed (non-gendered)" },
          { key: "match_score", value: "260 (substring +200, tokens +60)" },
        ],
        matcherNote:
          "Normalized fillers ('uh') & punctuation, passed women's/men's guardrails, selected top deterministic score.",
      },
      {
        stage: "GET_DATE",
        stageIndex: 2,
        headline: "Relative weekday parsed in America/New_York",
        latencyLabel: "12 ms · 0 LLM calls",
        twimlAction: 'extract_date_from_speech("Thursday", ZoneInfo("America/New_York"))',
        callerLine: {
          speaker: "Caller",
          text: "This Thursday works best for me.",
        },
        agentLine: {
          speaker: "Agent",
          text: "Got it! Do you have a preferred time or stylist? Or I can show you what's available.",
        },
        entities: [
          { key: "date", value: targetDateStr },
          { key: "timezone", value: "America/New_York" },
          { key: "next_stage", value: "Stage.GET_TIME_AND_STYLIST" },
        ],
      },
      {
        stage: "GET_TIME_AND_STYLIST",
        stageIndex: 3,
        headline: "Time + stylist matched -> top 3 ranked slots returned",
        latencyLabel: "21 ms · 0 LLM calls",
        twimlAction: "fuzzy_match_stylist + select_best_slots(max_count=3)",
        callerLine: {
          speaker: "Caller",
          text: "Thursday at ten in the morning with Elena.",
          highlight: "ten in the morning with Elena",
        },
        agentLine: {
          speaker: "Agent",
          text: "I have 10 AM with Elena Rostova, 1:30 PM with Elena Rostova, or 3 PM with Sofia Chen. Which works best?",
        },
        entities: [
          { key: "preferred_time", value: "10:00 (600 min)" },
          { key: "stylist_id", value: "1 · Elena Rostova" },
          { key: "displayed_slots", value: "3 options ranked" },
        ],
      },
      {
        stage: "HOLD_SLOT",
        stageIndex: 4,
        headline: "Option #1 picked -> SELECT ... FOR UPDATE hold locked",
        latencyLabel: "24 ms · 0 LLM calls",
        twimlAction: "create_hold() -> stylists.id FOR UPDATE + 5m HOLD",
        callerLine: {
          speaker: "Caller",
          text: "The first one, ten AM with Elena.",
        },
        agentLine: {
          speaker: "Agent",
          text: "I've reserved 10 AM with Elena Rostova for you. This hold lasts 5 minutes. Should I confirm this booking?",
        },
        entities: [
          { key: "booking_status", value: "HOLD (expires in 5m)" },
          { key: "row_lock", value: "stylists.id = 1 FOR UPDATE" },
          { key: "held_booking_id", value: "demo-voice-b4a9102f" },
        ],
      },
      {
        stage: "CONFIRM",
        stageIndex: 5,
        headline: "Explicit confirmation -> exclusion-safe COMMIT",
        latencyLabel: "19 ms · 0 LLM calls",
        twimlAction: "confirm_booking() -> BookingStatus.CONFIRMED",
        callerLine: {
          speaker: "Caller",
          text: "Yes, confirm it!",
        },
        agentLine: {
          speaker: "Agent",
          text: "Perfect! Your booking is confirmed with Elena Rostova. A confirmation will be sent to your phone. Thanks for calling!",
        },
        entities: [
          { key: "booking_status", value: "CONFIRMED" },
          { key: "exclusion_guard", value: "no_overlapping_active_bookings" },
          { key: "next_stage", value: "Stage.DONE" },
        ],
      },
      {
        stage: "DONE",
        stageIndex: 6,
        headline: "TwiML <Hangup/> + asyncio.create_task(generate_summary_for_call)",
        latencyLabel: "18 ms avg/turn · 0 LLM turn calls",
        twimlAction: "build_say_hangup_with_summary(call_sid)",
        agentLine: {
          speaker: "Agent",
          text: "Call ended cleanly. Background task persisted structured CallSummary and semantic transcript chunk.",
        },
        entities: [
          { key: "call_sid", value: "CA_VOICE_DEMO_01" },
          { key: "summary_status", value: "CallSummaryStatus.CONFIRMED" },
          { key: "async_task", value: "asyncio.create_task()" },
        ],
      },
    ],
    [targetDateStr]
  );

  const currentStep = steps[stepIdx] ?? steps[0];
  const transcriptLines = useMemo(() => {
    const items: TranscriptLine[] = [];
    for (let i = 0; i <= stepIdx; i += 1) {
      const s = steps[i];
      if (s.callerLine) items.push(s.callerLine);
      items.push(s.agentLine);
    }
    return items;
  }, [stepIdx, steps]);

  const isDone = currentStep.stage === "DONE";

  useEffect(() => {
    if (!audioEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const utteranceText = currentStep.callerLine
      ? `${currentStep.callerLine.text} ... ${currentStep.agentLine.text}`
      : currentStep.agentLine.text;
    const utterance = new SpeechSynthesisUtterance(utteranceText);
    utterance.rate = 1.04;
    synth.speak(utterance);

    return () => {
      synth.cancel();
    };
  }, [audioEnabled, currentStep]);

  useEffect(() => {
    if (!isPlaying || stepIdx >= steps.length - 1) return;
    const delayMs = prefersReducedMotion ? 700 : 1650;
    timerRef.current = setTimeout(() => {
      const next = Math.min(stepIdx + 1, steps.length - 1);
      setStepIdx(next);
      if (next >= steps.length - 1) {
        setIsPlaying(false);
      }
    }, delayMs);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isPlaying, stepIdx, steps.length, prefersReducedMotion]);

  const handleReset = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setIsPlaying(false);
    setStepIdx(0);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  const handleStepNext = () => {
    setIsPlaying(false);
    setStepIdx((prev) => Math.min(prev + 1, steps.length - 1));
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (stepIdx >= steps.length - 1) {
      setStepIdx(0);
    }
    setIsPlaying(true);
  };

  const handleDownloadIcs = () => {
    const tz = "America/New_York";
    const startUtc = parseBookingDateTime("10:00", targetDateStr, tz);
    const endUtc = parseBookingDateTime("12:30", targetDateStr, tz);
    const content = buildIcsContent({
      uid: `voice-demo-${targetDateStr}@atelier-studio.convo.app`,
      startUtc,
      endUtc,
      summary: "Balayage & Gloss with Elena Rostova",
      description: [
        "Appointment at Atelier Hair Studio (Booked via Voice IVR)",
        "Service: Balayage & Gloss",
        "Stylist: Elena Rostova",
        "Customer: Maya Lin (+1 555-019-1001)",
      ].join("\n"),
      location: "Atelier Hair Studio · 142 Mercer St, New York, NY",
      status: "CONFIRMED",
    });
    downloadIcsFile(`atelier-studio-voice-${targetDateStr}.ics`, content);
  };

  return (
    <div className="space-y-6">
      {/* Control Strip */}
      <Card className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant="accent">
            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
            Simulated · mirrors Backend/app/voice.py
          </Badge>
          <Badge variant="neutral">Zero Twilio / OpenAI Calls</Badge>
          <Badge variant="success">
            Step {stepIdx + 1} / {steps.length} · {currentStep.stage}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleTogglePlay}
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isDone ? "Replay Call" : "Play Call"}</span>
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleStepNext}
            disabled={isDone}
          >
            <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Step Next</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleReset}
            disabled={stepIdx === 0 && !isPlaying}
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </Button>
          <Button
            type="button"
            variant={audioEnabled ? "primary" : "ghost"}
            size="sm"
            onClick={() => setAudioEnabled((v) => !v)}
            aria-pressed={audioEnabled}
          >
            {audioEnabled ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{audioEnabled ? "Audio On" : "Audio Off"}</span>
          </Button>
        </div>
      </Card>

      {/* 3-Panel Interactive Simulator */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Left: Simulated Phone Call */}
        <Card className="lg:col-span-4 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/90">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
                <PhoneCall className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-50">
                  Maya Lin · +1 555-019-1001
                </p>
                <p className="text-xs text-slate-400">
                  Inbound TwiML · Polly.Joanna
                </p>
              </div>
            </div>
            <Badge variant={isDone ? "success" : "accent"}>
              {isDone ? "Hangup" : "Live"}
            </Badge>
          </div>

          {/* Subtle Waveform */}
          <div
            aria-hidden="true"
            className="h-11 rounded-xl bg-[#090d16] border border-slate-800/90 px-4 flex items-center justify-between gap-1.5"
          >
            <span className="text-[11px] font-mono text-slate-400 shrink-0">
              PCM 8kHz
            </span>
            <div className="flex items-center gap-1 h-7 flex-1 justify-end">
              {WAVEFORM_BAR_HEIGHTS.map((heightPct, idx) => {
                const activeBar = isPlaying && !prefersReducedMotion;
                const displayHeight =
                  isDone ? 18 : activeBar ? ((heightPct + stepIdx * 11) % 85) + 15 : Math.round(heightPct * 0.45);
                return (
                  <span
                    key={idx}
                    style={{ height: `${displayHeight}%` }}
                    className={`w-1 rounded-full transition-all duration-300 ${
                      isDone
                        ? "bg-emerald-400/50"
                        : isPlaying
                          ? "bg-indigo-400"
                          : "bg-indigo-400/45"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Live Transcript */}
          <div
            role="log"
            aria-live="polite"
            aria-label="Simulated voice call transcript"
            className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1 scrollbar-hide"
          >
            {transcriptLines.map((line, index) => {
              const isCaller = line.speaker === "Caller";
              return (
                <div
                  key={`${index}-${line.speaker}`}
                  className={`rounded-xl p-3 text-xs leading-relaxed border ${
                    isCaller
                      ? "bg-indigo-500/15 border-indigo-500/30 text-slate-100 ml-4"
                      : "bg-[#182034] border-slate-700/80 text-slate-200 mr-4"
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    {line.speaker}
                  </p>
                  <p>{line.text}</p>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Center: Live 7-Stage FSM & Telemetry */}
        <Card className="lg:col-span-4 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/90">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-50">
                7-Stage Voice FSM
              </h2>
            </div>
            <Badge variant="accent">{currentStep.latencyLabel}</Badge>
          </div>

          <ol className="space-y-2">
            {VOICE_FSM_STAGES.map((stage, idx) => {
              const isCurrent = idx === currentStep.stageIndex;
              const isCompleted =
                idx < currentStep.stageIndex || (isDone && idx === 6);
              return (
                <li
                  key={stage.id}
                  className={`rounded-xl px-3 py-2 border text-xs transition-colors flex items-center justify-between gap-2 ${
                    isCurrent
                      ? "bg-indigo-500/15 border-indigo-400/50 text-slate-50"
                      : isCompleted
                        ? "bg-emerald-500/10 border-emerald-500/30 text-slate-200"
                        : "bg-[#090d16] border-slate-800/90 text-slate-400"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">{stage.label}</p>
                    <p className="font-mono text-[11px] text-slate-400 truncate">
                      {stage.handler}()
                    </p>
                  </div>
                  <Badge
                    variant={
                      isCurrent ? "accent" : isCompleted ? "success" : "neutral"
                    }
                  >
                    {isCurrent ? "Active" : isCompleted ? "Done" : "Queued"}
                  </Badge>
                </li>
              );
            })}
          </ol>

          <div className="rounded-xl bg-[#090d16] border border-slate-800/90 p-3.5 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Current Step Telemetry
            </p>
            <p className="text-xs font-medium text-slate-100">
              {currentStep.headline}
            </p>
            <code className="block font-mono text-[11px] text-indigo-300 break-words">
              {currentStep.twimlAction}
            </code>
            {currentStep.matcherNote && (
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {currentStep.matcherNote}
              </p>
            )}
            <div className="pt-1 flex flex-wrap gap-1.5">
              {currentStep.entities.map((entity) => (
                <span
                  key={entity.key}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#182034] border border-slate-700/80 text-[11px] font-mono text-slate-200"
                >
                  <span className="text-indigo-300">{entity.key}:</span>
                  <span>{entity.value}</span>
                </span>
              ))}
            </div>
          </div>
        </Card>

        {/* Right: Async Post-Call Summary Card */}
        <Card className="lg:col-span-4 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/90">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-50">
                Async Post-Call Summary
              </h2>
            </div>
            <Badge variant={isDone ? "success" : "neutral"}>
              {isDone ? "Persisted" : "Pending Hangup"}
            </Badge>
          </div>

          {!isDone ? (
            <div className="rounded-xl bg-[#090d16] border border-slate-800/90 p-5 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-slate-100">
                Waiting for Stage 7 (DONE)
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                Mirrors{" "}
                <code className="font-mono text-indigo-300">
                  asyncio.create_task(generate_summary_for_call())
                </code>{" "}
                triggered inside{" "}
                <code className="font-mono text-slate-200">
                  build_say_hangup_with_summary()
                </code>{" "}
                so Twilio hangup stays non-blocking.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleStepNext}
              >
                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Advance to Next Stage</span>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl p-4 bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3">
                <CheckCircle2
                  className="w-5 h-5 text-emerald-300 shrink-0"
                  aria-hidden="true"
                />
                <div className="text-xs">
                  <p className="font-semibold text-emerald-200">
                    Booking Status: Confirmed
                  </p>
                  <p className="text-slate-300">
                    Saved to call_summaries · CallSid CA_VOICE_DEMO_01
                  </p>
                </div>
              </div>

              <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 text-xs space-y-2.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Customer Name</span>
                  <span className="font-medium text-slate-50">
                    Maya Lin (+1 555-019-1001)
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Service Requested</span>
                  <span className="font-medium text-slate-50">
                    Balayage &amp; Gloss
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Preferred Stylist</span>
                  <span className="font-medium text-slate-50">
                    Elena Rostova
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Appointment (Shop TZ)</span>
                  <span className="font-medium text-slate-50 tabular-nums">
                    {targetDateStr} · 10:00 AM EST
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Timezone</span>
                  <span className="font-mono text-indigo-300">
                    America/New_York
                  </span>
                </div>
              </div>

              <div className="rounded-xl p-3.5 bg-[#090d16] border border-slate-800/90 space-y-1.5 text-xs">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Key Notes (call_summary.py schema)
                </p>
                <ul className="space-y-1 text-slate-300 list-disc pl-4">
                  <li>Matched &ldquo;balayage and gloss&rdquo; deterministically (score 260).</li>
                  <li>Hold locked via SELECT ... FOR UPDATE before CONFIRM commit.</li>
                </ul>
              </div>

              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleDownloadIcs}
                className="w-full"
              >
                <Calendar className="w-4 h-4" aria-hidden="true" />
                <span>Download .ics</span>
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default VoiceIvrSimulator;
