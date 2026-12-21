"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertCircle,
  BarChart3,
  Calendar,
  Car,
  Clock,
  DollarSign,
  Edit2,
  Eye,
  HelpCircle,
  LogIn,
  Plus,
  Scissors,
  Send,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  AnalyticsDashboard,
  CallSummariesSection,
  CustomerLookupCard,
  PinStatusButton,
  PromosTab,
  ScheduleGrid,
  ServiceBookingBadge,
  ServiceBookingsModal,
  TimeOffApprovalCard,
} from "@/components/owner";
import type {
  AIInsights,
  CustomerProfile,
  OwnerMessage,
  ScheduleBooking,
} from "@/lib/owner-types";
import { formatMoney } from "@/lib/owner-utils";
import { addDaysToDateString } from "@/lib/timezone";
import {
  buildDemoCallSummaries,
  buildDemoSchedule,
  buildDemoServiceBookings,
  buildDemoTimeOffRequests,
  DEMO_AI_INSIGHTS,
  DEMO_ANALYTICS_30D,
  DEMO_ANALYTICS_7D,
  DEMO_ASK_ANSWERS,
  DEMO_CUSTOMERS,
  DEMO_PIN_STATUSES,
  DEMO_PROMOS,
  DEMO_SERVICES,
  DEMO_SHOP_INFO,
  DEMO_SHOP_TIMEZONE,
  DEMO_SERVICE_BOOKING_COUNTS,
  DEMO_STYLISTS,
} from "@/lib/demo-owner-data";

type RightView = "services" | "stylists" | "promos" | "analytics" | "schedule" | "ask";

const READ_ONLY_MSG = "Read-only demo mode — sign in to save changes to a live shop.";

export default function DemoOwnerDashboardPage() {
  const [rightView, setRightView] = useState<RightView>("services");
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Left Chat
  const [messages, setMessages] = useState<OwnerMessage[]>([
    {
      id: "demo-welcome",
      role: "assistant",
      text: "Welcome to the Atelier Hair Studio interactive demo! Click a quick action like \"Show my services\" or explore tabs on the right.",
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  // Call Summaries (expanded by default in demo)
  const [callExpanded, setCallExpanded] = useState(true);
  const callSummaries = useMemo(() => buildDemoCallSummaries(), []);

  // Time Off Requests
  const timeOffRequests = useMemo(() => buildDemoTimeOffRequests(), []);

  // Services Modal
  const [modalServiceId, setModalServiceId] = useState<number | null>(null);
  const modalService = DEMO_SERVICES.find((s) => s.id === modalServiceId) ?? null;
  const modalBookings = useMemo(
    () => (modalServiceId ? buildDemoServiceBookings(modalServiceId) : []),
    [modalServiceId]
  );

  // Promos
  const [promoActionOpenId, setPromoActionOpenId] = useState<number | null>(null);

  // Analytics
  const [analyticsRange, setAnalyticsRange] = useState<"7d" | "30d">("7d");
  const [aiInsights, setAiInsights] = useState<AIInsights | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Schedule
  const [scheduleDate, setScheduleDate] = useState(() => buildDemoSchedule().date);
  const [styleFilter, setStyleFilter] = useState("");
  const [selectedBooking, setSelectedBooking] = useState<ScheduleBooking | null>(null);
  const demoSchedule = useMemo(() => buildDemoSchedule(scheduleDate), [scheduleDate]);

  // Customer Lookup
  const [lookupIdentity, setLookupIdentity] = useState("maya.lin@example.com");
  const [lookupProfile, setLookupProfile] = useState<CustomerProfile | null>(
    DEMO_CUSTOMERS["maya.lin@example.com"]
  );
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Ask Convo Demo Q&A
  const [askQuestion, setAskQuestion] = useState("");
  const [askLog, setAskLog] = useState<
    { id: string; q: string; a: string }[]
  >([
    {
      id: "ask-init",
      q: "Did anyone request ammonia-free gloss on recent calls?",
      a: DEMO_ASK_ANSWERS[0].answer,
    },
  ]);

  const showReadOnlyToast = (customMessage?: string) => {
    setDemoNotice(customMessage || READ_ONLY_MSG);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setDemoNotice(null), 4500);
  };

  const quickActions = [
    "Show my services",
    "List stylists",
    "Add a service",
    "Change price of a service",
    "Add promotions",
  ];

  const handleSendChat = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: "user", text: trimmed },
    ]);
    setInputValue("");
    const lower = trimmed.toLowerCase();

    const mutatingKeywords = [
      "add ",
      "create ",
      "change price",
      "edit ",
      "update ",
      "remove ",
      "delete ",
      "set stylist",
      "approve",
      "deny",
      "cancel ",
    ];
    if (mutatingKeywords.some((k) => lower.includes(k))) {
      showReadOnlyToast();
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now() + 1}`,
          role: "assistant",
          text: READ_ONLY_MSG,
        },
      ]);
      return;
    }

    setChatLoading(true);
    setTimeout(() => {
      let reply =
        "In this read-only demo, you can inspect all 6 services, 4 stylists, 2 promos, 7d/30d analytics, EST schedule grid, and 3 call summaries.";
      if (lower.includes("service")) {
        reply = `Active services (${DEMO_SERVICES.length}): ${DEMO_SERVICES.map(
          (s) => `${s.name} (${formatMoney(s.price_cents)}, ${s.duration_minutes}m)`
        ).join(" · ")}`;
      } else if (lower.includes("stylist")) {
        reply = `Active stylists (${DEMO_STYLISTS.length}): ${DEMO_STYLISTS.map(
          (s) => `${s.name} (${s.work_start}–${s.work_end} EST)`
        ).join(" · ")}`;
      } else if (lower.includes("promo")) {
        reply = "Active promos: WELCOME15 (15% off first visit) and MIDWEEK10 ($10 off Tue–Thu).";
      }
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now() + 2}`, role: "assistant", text: reply },
      ]);
      setChatLoading(false);
    }, 180);
  };

  const handleCustomerSearch = () => {
    const key = lookupIdentity.trim().toLowerCase();
    if (!key) {
      setLookupError("Enter maya.lin@example.com or liam.carter@example.com to preview.");
      setLookupProfile(null);
      return;
    }
    const found = DEMO_CUSTOMERS[key];
    if (found) {
      setLookupProfile(found);
      setLookupError(null);
    } else {
      setLookupProfile(null);
      setLookupError(
        "Demo profiles available: maya.lin@example.com, liam.carter@example.com"
      );
    }
  };

  const handleGenerateInsights = () => {
    setAiLoading(true);
    setTimeout(() => {
      setAiInsights(DEMO_AI_INSIGHTS);
      setAiLoading(false);
    }, 250);
  };

  const handleAskSubmit = (questionText: string) => {
    const q = questionText.trim();
    if (!q) return;
    const lower = q.toLowerCase();
    const matched = DEMO_ASK_ANSWERS.find((item) =>
      item.keywords.some((kw) => lower.includes(kw))
    );
    const answer =
      matched?.answer ||
      "Sample RAG insight: Weekly revenue is $910.00 across 7 confirmed appointments (0.0% no-shows), with peak demand between 10:00 AM and 4:00 PM EST.";
    setAskLog((prev) => [...prev, { id: `ask_${Date.now()}`, q, a: answer }]);
    setAskQuestion("");
  };

  return (
    <div className="min-h-screen bg-[#0a0e1a] text-white">
      {/* Sticky Read-Only Demo Banner */}
      <div className="sticky top-0 z-50 bg-gradient-to-r from-[#0f172a] via-[#131d36] to-[#1a1433] border-b border-[#00d4ff]/30 px-4 py-2.5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-gray-200">
            <Eye className="w-4 h-4 text-[#00d4ff] flex-shrink-0" aria-hidden="true" />
            <span>
              <strong>Interactive Demo Mode (Read-Only)</strong> · Sample data for{" "}
              <span className="text-[#00d4ff]">{DEMO_SHOP_INFO.name}</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/s/atelier-studio/chat"
              className="text-xs px-3 py-1.5 rounded-full glass border border-white/15 text-gray-200 hover:text-white hover:border-[#00d4ff]/50 transition-colors"
            >
              Try Customer Chat
            </Link>
            <Link
              href="/sign-in"
              className="text-xs px-3.5 py-1.5 rounded-full btn-neon inline-flex items-center gap-1.5 font-medium"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              Sign In to Manage Your Shop
            </Link>
          </div>
        </div>
      </div>

      {/* Header matching /s/[slug]/owner */}
      <header className="glass border-b border-white/5 bg-[#0a0e1a]/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00d4ff] via-[#a855f7] to-[#ec4899] flex items-center justify-center shadow-neon"
              aria-label="Back to Convo home"
            >
              <Store className="w-5 h-5 text-white" aria-hidden="true" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-white">{DEMO_SHOP_INFO.name}</h1>
              <p className="text-xs text-gray-500">
                Owner Dashboard · America/New_York (EST) Demo
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              href="/s/atelier-studio/cab"
              className="text-xs px-3 py-1.5 rounded-full glass border border-white/10 text-gray-300 hover:text-white hover:border-[#00d4ff]/50 transition-all flex items-center gap-1.5"
            >
              <Car className="w-3 h-3 text-[#00d4ff]" aria-hidden="true" />
              Demo Cab Booking
            </Link>
            <Link
              href="/employee/atelier-studio"
              className="text-xs px-3 py-1.5 rounded-full glass border border-white/10 text-gray-300 hover:text-white hover:border-[#a855f7]/50 transition-all flex items-center gap-1.5"
            >
              <Users className="w-3 h-3 text-[#a855f7]" aria-hidden="true" />
              Employee Portal (PIN 1234)
            </Link>
          </div>
        </div>
      </header>

      {/* Inline Read-Only Action Guard Toast */}
      <AnimatePresence>
        {demoNotice && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="fixed bottom-5 right-5 z-50 max-w-md glass-strong rounded-2xl border border-amber-400/40 bg-[#141b30]/95 px-4 py-3 shadow-2xl flex items-center gap-3"
          >
            <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0" aria-hidden="true" />
            <p className="text-xs text-amber-100">{demoNotice}</p>
            <button
              type="button"
              onClick={() => setDemoNotice(null)}
              aria-label="Dismiss notice"
              className="text-gray-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Service Bookings Modal */}
      <ServiceBookingsModal
        open={modalServiceId !== null}
        serviceName={modalService?.name || "Service"}
        bookings={modalBookings}
        loading={false}
        shopTimezone={DEMO_SHOP_TIMEZONE}
        onClose={() => setModalServiceId(null)}
      />

      {/* Main Content Grid */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 grid lg:grid-cols-[1.2fr_0.8fr] gap-6">
        {/* Left Column */}
        <section className="space-y-6">
          <div className="glass-card rounded-2xl p-6 border border-white/5">
            <div
              role="log"
              aria-live="polite"
              aria-label="Owner assistant demo conversation"
              className="space-y-4 max-h-80 overflow-y-auto scrollbar-hide"
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`max-w-[85%] px-4 py-3 rounded-2xl text-sm ${
                    msg.role === "assistant"
                      ? "glass border border-white/5 text-gray-200"
                      : "bg-gradient-to-r from-[#00d4ff] to-[#a855f7] text-white ml-auto shadow-neon"
                  }`}
                >
                  {msg.text}
                </div>
              ))}
              {chatLoading && (
                <div className="text-xs text-gray-400">Thinking...</div>
              )}
            </div>

            <div className="mt-6">
              <p className="text-xs text-gray-500 mb-3 flex items-center gap-2">
                <Sparkles className="w-3 h-3 text-[#00d4ff]" />
                Quick actions
              </p>
              <div className="flex flex-wrap gap-2">
                {quickActions.map((action) => (
                  <button
                    type="button"
                    key={action}
                    onClick={() => handleSendChat(action)}
                    className="px-3 py-2 rounded-full glass border border-white/10 hover:bg-white/10 text-gray-300 hover:text-white text-xs transition-all"
                  >
                    {action}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 flex items-center gap-2">
              <input
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSendChat(inputValue)}
                placeholder="Ask about services, stylists, or promos..."
                aria-label="Demo owner command input"
                className="flex-1 px-4 py-3 rounded-full input-glass text-sm"
              />
              <button
                type="button"
                onClick={() => handleSendChat(inputValue)}
                className="px-5 py-3 rounded-full btn-neon text-sm font-medium flex items-center gap-2"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                Send
              </button>
            </div>

            {/* Call Summaries (expanded by default) */}
            <CallSummariesSection
              summaries={callSummaries}
              loading={false}
              expanded={callExpanded}
              shopTimezone={DEMO_SHOP_TIMEZONE}
              onToggleExpanded={() => setCallExpanded((v) => !v)}
              onRefresh={() =>
                showReadOnlyToast("Sample call summaries are up to date in demo mode.")
              }
            />
          </div>

          <TimeOffApprovalCard
            requests={timeOffRequests}
            stylists={DEMO_STYLISTS}
            loading={false}
            reviewLoading={null}
            onRefresh={() => showReadOnlyToast("Demo time-off queue is static in read-only mode.")}
            onApprove={() => showReadOnlyToast()}
            onReject={() => showReadOnlyToast()}
          />
        </section>

        {/* Right Column */}
        <aside className="space-y-6">
          <div
            role="tablist"
            aria-label="Owner dashboard sections"
            className="glass-card rounded-2xl p-2 flex flex-wrap gap-1 border border-white/5"
          >
            {(
              [
                { key: "services", label: "Services", Icon: Scissors },
                { key: "stylists", label: "Stylists", Icon: Users },
                { key: "promos", label: "Promos", Icon: Tag },
                { key: "analytics", label: "Analytics", Icon: BarChart3 },
                { key: "schedule", label: "Schedule", Icon: Calendar },
                { key: "ask", label: "Ask", Icon: HelpCircle },
              ] as const
            ).map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={rightView === key}
                onClick={() => setRightView(key)}
                className={`flex-1 min-w-[90px] px-3 py-2 rounded-full text-xs font-medium transition-all flex items-center justify-center gap-1 ${
                  rightView === key
                    ? "btn-neon"
                    : "text-gray-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon className="w-3 h-3" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          {rightView === "services" && (
            <div className="glass-card rounded-2xl p-6 border border-white/5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Scissors className="w-4 h-4 text-[#00d4ff]" aria-hidden="true" />
                    Current services
                  </h2>
                  <p className="text-xs text-gray-500">
                    Click a booking badge to inspect upcoming appointments (EST).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => showReadOnlyToast()}
                  className="px-3 py-1.5 rounded-full btn-neon text-xs font-medium flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  Add
                </button>
              </div>
              <div className="space-y-3">
                {DEMO_SERVICES.map((service) => (
                  <div
                    key={service.id}
                    className="glass rounded-xl p-3 border border-white/5 hover:border-[#00d4ff]/30 transition-all"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-white">{service.name}</p>
                        <p className="text-xs text-gray-500 flex items-center gap-2 mt-1">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            {service.duration_minutes} min
                          </span>
                          <span>·</span>
                          <span className="flex items-center gap-0.5 text-emerald-400">
                            <DollarSign className="w-3 h-3" aria-hidden="true" />
                            {formatMoney(service.price_cents)}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <ServiceBookingBadge
                          count={DEMO_SERVICE_BOOKING_COUNTS[service.id] ?? 0}
                          onClick={() => setModalServiceId(service.id)}
                        />
                        <button
                          type="button"
                          onClick={() => showReadOnlyToast()}
                          aria-label={`Edit ${service.name}`}
                          className="p-1.5 rounded-lg glass border border-white/10 text-gray-400 hover:text-[#00d4ff]"
                        >
                          <Edit2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => showReadOnlyToast()}
                          aria-label={`Delete ${service.name}`}
                          className="p-1.5 rounded-lg glass border border-white/10 text-gray-400 hover:text-red-400"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {rightView === "stylists" && (
            <div className="glass-card rounded-2xl p-6 border border-white/5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#a855f7]" aria-hidden="true" />
                    Current stylists
                  </h2>
                  <p className="text-xs text-gray-500">
                    Shift windows in America/New_York (EST).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => showReadOnlyToast()}
                  className="px-3 py-1.5 rounded-full bg-[#a855f7]/20 text-[#a855f7] border border-[#a855f7]/30 text-xs font-medium flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  Add
                </button>
              </div>
              <div className="space-y-3">
                {DEMO_STYLISTS.map((stylist) => (
                  <div
                    key={stylist.id}
                    className="glass rounded-xl p-3 border border-white/5 hover:border-[#a855f7]/30 transition-all"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-white">{stylist.name}</p>
                        <p className="text-xs text-gray-500 flex items-center gap-1 mt-1">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {stylist.work_start}–{stylist.work_end} EST
                        </p>
                        <p className="text-xs text-gray-500 mt-1">
                          {stylist.specialties.join(", ")}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => showReadOnlyToast()}
                            aria-label={`Edit ${stylist.name} hours`}
                            className="p-1.5 rounded-lg glass border border-white/10 text-gray-400 hover:text-[#a855f7]"
                          >
                            <Edit2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => showReadOnlyToast()}
                            aria-label={`Delete ${stylist.name}`}
                            className="p-1.5 rounded-lg glass border border-white/10 text-gray-400 hover:text-red-400"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                        <PinStatusButton
                          stylistId={stylist.id}
                          stylistName={stylist.name}
                          pinStatus={DEMO_PIN_STATUSES[stylist.id]}
                          onOpenModal={() => showReadOnlyToast()}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {rightView === "promos" && (
            <PromosTab
              promos={DEMO_PROMOS}
              services={DEMO_SERVICES}
              actionOpenId={promoActionOpenId}
              actionLoading={false}
              onOpenWizard={() => showReadOnlyToast()}
              onToggleActive={() => showReadOnlyToast()}
              onRemove={() => showReadOnlyToast()}
              onSetActionOpenId={setPromoActionOpenId}
            />
          )}

          {rightView === "analytics" && (
            <AnalyticsDashboard
              range={analyticsRange}
              summary={analyticsRange === "7d" ? DEMO_ANALYTICS_7D : DEMO_ANALYTICS_30D}
              loading={false}
              aiInsights={aiInsights}
              aiLoading={aiLoading}
              aiError={null}
              onChangeRange={setAnalyticsRange}
              onFetchAiInsights={handleGenerateInsights}
            />
          )}

          {rightView === "ask" && (
            <div className="glass-card rounded-2xl p-6 border border-white/5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-[#00d4ff]" aria-hidden="true" />
                  Ask Convo (Demo Transcripts &amp; Metrics)
                </h2>
                <p className="text-xs text-gray-500 mt-1">
                  Instant simulated answers grounded in Atelier Hair Studio&apos;s demo data.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  "Who prefers ammonia-free gloss?",
                  "How much revenue in 7 days?",
                  "What is on today's schedule?",
                ].map((sampleQ) => (
                  <button
                    key={sampleQ}
                    type="button"
                    onClick={() => handleAskSubmit(sampleQ)}
                    className="text-xs px-3 py-1.5 rounded-full glass border border-[#00d4ff]/25 text-[#00d4ff] hover:bg-[#00d4ff]/10 transition-colors"
                  >
                    {sampleQ}
                  </button>
                ))}
              </div>
              <div className="space-y-3 max-h-72 overflow-y-auto scrollbar-hide">
                {askLog.map((entry) => (
                  <div key={entry.id} className="glass rounded-xl p-3 border border-white/5 space-y-1.5">
                    <p className="text-xs font-semibold text-[#00d4ff]">Q: {entry.q}</p>
                    <p className="text-xs text-gray-300 leading-relaxed">{entry.a}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={askQuestion}
                  onChange={(e) => setAskQuestion(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAskSubmit(askQuestion)}
                  placeholder="Ask a demo question..."
                  aria-label="Ask demo question"
                  className="flex-1 px-3 py-2 rounded-full input-glass text-xs"
                />
                <button
                  type="button"
                  onClick={() => handleAskSubmit(askQuestion)}
                  className="px-4 py-2 rounded-full btn-neon text-xs font-medium"
                >
                  Ask
                </button>
              </div>
            </div>
          )}

          <CustomerLookupCard
            identity={lookupIdentity}
            loading={false}
            error={lookupError}
            profile={lookupProfile}
            onIdentityChange={setLookupIdentity}
            onSearch={handleCustomerSearch}
          />

          <div className="glass-card rounded-2xl p-4 border border-white/5">
            <h3 className="text-xs font-semibold text-gray-400 mb-3">Shop Info</h3>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Name</span>
                <span className="text-white">{DEMO_SHOP_INFO.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Slug</span>
                <span className="text-[#00d4ff] font-mono">{DEMO_SHOP_INFO.slug}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Phone</span>
                <span className="text-white">{DEMO_SHOP_INFO.phone}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Timezone</span>
                <span className="text-white">{DEMO_SHOP_TIMEZONE.replace("_", " ")}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Category</span>
                <span className="text-white capitalize">{DEMO_SHOP_INFO.category}</span>
              </div>
            </div>
          </div>
        </aside>
      </main>

      {rightView === "schedule" && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-10">
          <ScheduleGrid
            date={demoSchedule.date}
            shopTimezone={DEMO_SHOP_TIMEZONE}
            stylists={demoSchedule.stylists}
            bookings={demoSchedule.bookings}
            timeOff={demoSchedule.time_off}
            loading={false}
            styleFilter={styleFilter}
            selectedBooking={selectedBooking}
            onDateChange={setScheduleDate}
            onPrevDay={() => setScheduleDate((d) => addDaysToDateString(d, -1))}
            onNextDay={() => setScheduleDate((d) => addDaysToDateString(d, 1))}
            onStyleFilterChange={setStyleFilter}
            onSelectBooking={setSelectedBooking}
            onReschedule={() => showReadOnlyToast()}
            onCancel={() => showReadOnlyToast()}
          />
        </section>
      )}
    </div>
  );
}
