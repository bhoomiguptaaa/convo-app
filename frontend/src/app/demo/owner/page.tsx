"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Clock,
  DollarSign,
  Edit2,
  Eye,
  HelpCircle,
  LogIn,
  Plus,
  Scissors,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  AnalyticsDashboard,
  AuditLogPanel,
  CallSummariesSection,
  CustomerLookupCard,
  OwnerWorkspaceShell,
  PinStatusButton,
  PromosTab,
  ScheduleGrid,
  ServiceBookingBadge,
  ServiceBookingsModal,
  TimeOffApprovalCard,
  type OwnerNavSection,
} from "@/components/owner";
import { Badge, Button, Card, Input, LinkButton } from "@/components/ui";
import type { ServiceBooking } from "@/hooks/useOwnerServiceBookings";
import type {
  AIInsights,
  CustomerProfile,
  OwnerMessage,
  ScheduleBooking,
} from "@/lib/owner-types";
import {
  buildIcsContent,
  downloadIcsFile,
  parseBookingDateTime,
} from "@/lib/ics";
import { formatMoney } from "@/lib/owner-utils";
import { addDaysToDateString } from "@/lib/timezone";
import {
  buildDemoAuditLog,
  buildDemoCallSummaries,
  buildDemoSchedule,
  buildDemoServiceBookings,
  buildDemoTimeOffRequests,
  DEMO_AI_INSIGHTS,
  DEMO_ANALYTICS_30D,
  DEMO_ANALYTICS_7D,
  DEMO_ASK_ANSWERS,
  DEMO_CUSTOMER_PRESETS,
  DEMO_CUSTOMERS,
  DEMO_PIN_STATUSES,
  DEMO_PROMOS,
  DEMO_SERVICE_BOOKING_COUNTS,
  DEMO_SERVICES,
  DEMO_SHOP_INFO,
  DEMO_SHOP_TIMEZONE,
  DEMO_STYLISTS,
} from "@/lib/demo-owner-data";

const READ_ONLY_MSG =
  "Read-only demo mode — sign in to save changes to a live shop.";

export default function DemoOwnerDashboardPage() {
  const [activeSection, setActiveSection] =
    useState<OwnerNavSection>("overview");
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Right Panel: Commands Chat
  const [messages, setMessages] = useState<OwnerMessage[]>([
    {
      id: "demo-welcome",
      role: "assistant",
      text: "Welcome to the Atelier Hair Studio interactive demo! Click a quick action like \"Show my services\" or switch sections from the sidebar.",
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  // Call Summaries
  const [callExpanded, setCallExpanded] = useState(true);
  const callSummaries = useMemo(() => buildDemoCallSummaries(), []);

  // Time Off Requests
  const timeOffRequests = useMemo(() => buildDemoTimeOffRequests(), []);
  const auditEvents = useMemo(() => buildDemoAuditLog(), []);

  // Services Modal
  const [modalServiceId, setModalServiceId] = useState<number | null>(null);
  const modalService =
    DEMO_SERVICES.find((s) => s.id === modalServiceId) ?? null;
  const modalBookings = useMemo(
    () => (modalServiceId ? buildDemoServiceBookings(modalServiceId) : []),
    [modalServiceId]
  );

  // Promos
  const [promoActionOpenId, setPromoActionOpenId] = useState<number | null>(
    null
  );

  // Analytics
  const [analyticsRange, setAnalyticsRange] = useState<"7d" | "30d">("7d");
  const [aiInsights, setAiInsights] = useState<AIInsights | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Schedule
  const [scheduleDate, setScheduleDate] = useState(
    () => buildDemoSchedule().date
  );
  const [styleFilter, setStyleFilter] = useState("");
  const [selectedBooking, setSelectedBooking] =
    useState<ScheduleBooking | null>(null);
  const demoSchedule = useMemo(
    () => buildDemoSchedule(scheduleDate),
    [scheduleDate]
  );

  // Customer Lookup
  const [lookupIdentity, setLookupIdentity] = useState("maya.lin@example.com");
  const [lookupProfile, setLookupProfile] = useState<CustomerProfile | null>(
    DEMO_CUSTOMERS["maya.lin@example.com"]
  );
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Ask AI Demo Q&A
  const [askQuestion, setAskQuestion] = useState("");
  const [askLog, setAskLog] = useState<{ id: string; q: string; a: string }[]>(
    [
      {
        id: "ask-init",
        q: "Did anyone request ammonia-free gloss on recent calls?",
        a: DEMO_ASK_ANSWERS[0].answer,
      },
    ]
  );

  const showReadOnlyToast = (customMessage?: string) => {
    setDemoNotice(customMessage || READ_ONLY_MSG);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setDemoNotice(null), 4500);
  };

  const handleDownloadScheduleIcs = (booking: ScheduleBooking) => {
    const startUtc = parseBookingDateTime(
      booking.start_time,
      demoSchedule.date,
      DEMO_SHOP_TIMEZONE
    );
    const endUtc = parseBookingDateTime(
      booking.end_time,
      demoSchedule.date,
      DEMO_SHOP_TIMEZONE
    );
    const serviceLabel = booking.secondary_service_name
      ? `${booking.service_name} + ${booking.secondary_service_name}`
      : booking.service_name;
    const descriptionParts = [
      `Appointment at ${DEMO_SHOP_INFO.name}`,
      `Service: ${serviceLabel}`,
      `Stylist: ${booking.stylist_name}`,
      `Customer: ${booking.customer_name || "Guest"}`,
    ];
    if (booking.preferred_style_text) {
      descriptionParts.push(`Style note: ${booking.preferred_style_text}`);
    }
    const content = buildIcsContent({
      uid: `${booking.id}@${DEMO_SHOP_INFO.slug}.convo.app`,
      startUtc,
      endUtc,
      summary: `${serviceLabel} with ${booking.stylist_name}`,
      description: descriptionParts.join("\n"),
      location: DEMO_SHOP_INFO.name,
      status: booking.status === "HOLD" ? "TENTATIVE" : "CONFIRMED",
    });
    downloadIcsFile(`${DEMO_SHOP_INFO.slug}-${booking.id}.ics`, content);
  };

  const handleDownloadServiceBookingIcs = (booking: ServiceBooking) => {
    const startUtc = parseBookingDateTime(
      booking.start_time,
      demoSchedule.date,
      DEMO_SHOP_TIMEZONE
    );
    const endUtc = parseBookingDateTime(
      booking.end_time,
      demoSchedule.date,
      DEMO_SHOP_TIMEZONE
    );
    const serviceLabel = modalService?.name || "Salon Appointment";
    const description = [
      `Appointment at ${DEMO_SHOP_INFO.name}`,
      `Service: ${serviceLabel}`,
      `Stylist: ${booking.stylist_name}`,
      `Customer: ${booking.customer_name || "Guest"}`,
    ].join("\n");
    const content = buildIcsContent({
      uid: `${booking.id}@${DEMO_SHOP_INFO.slug}.convo.app`,
      startUtc,
      endUtc,
      summary: `${serviceLabel} with ${booking.stylist_name}`,
      description,
      location: DEMO_SHOP_INFO.name,
      status: booking.status === "HOLD" ? "TENTATIVE" : "CONFIRMED",
    });
    downloadIcsFile(`${DEMO_SHOP_INFO.slug}-${booking.id}.ics`, content);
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
          (s) =>
            `${s.name} (${formatMoney(s.price_cents)}, ${s.duration_minutes}m)`
        ).join(" · ")}`;
      } else if (lower.includes("stylist")) {
        reply = `Active stylists (${DEMO_STYLISTS.length}): ${DEMO_STYLISTS.map(
          (s) => `${s.name} (${s.work_start}–${s.work_end} EST)`
        ).join(" · ")}`;
      } else if (lower.includes("promo")) {
        reply =
          "Active promos: WELCOME15 (15% off first visit) and MIDWEEK10 ($10 off Tue–Thu).";
      }
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now() + 2}`, role: "assistant", text: reply },
      ]);
      setChatLoading(false);
    }, 180);
  };

  const handleCustomerSearch = (overrideIdentity?: string) => {
    const query = (overrideIdentity ?? lookupIdentity).trim().toLowerCase();
    if (!query) {
      setLookupError(
        "Select a preset or enter maya.lin@example.com, chloe.bennett@example.com, or +15550191008."
      );
      setLookupProfile(null);
      return;
    }
    const found = DEMO_CUSTOMERS[query];
    if (found) {
      setLookupProfile(found);
      setLookupError(null);
    } else {
      setLookupProfile(null);
      setLookupError(
        "Demo profiles available: maya.lin@example.com, chloe.bennett@example.com, +15550191008, liam.carter@example.com"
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

  const activeAnalytics =
    analyticsRange === "7d" ? DEMO_ANALYTICS_7D : DEMO_ANALYTICS_30D;

  const demoBanner = (
    <div className="rounded-2xl bg-indigo-500/10 border border-indigo-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-100">
        <Eye className="w-4 h-4 text-indigo-300 shrink-0" aria-hidden="true" />
        <span>
          <strong>Interactive Demo Mode</strong> · Read-only sample data for{" "}
          <span className="text-indigo-300">{DEMO_SHOP_INFO.name}</span>
        </span>
      </div>
      <div className="flex items-center gap-2">
        <LinkButton href="/s/atelier-studio/chat" variant="secondary" size="sm">
          Customer Chat
        </LinkButton>
        <LinkButton href="/sign-in" variant="primary" size="sm">
          <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
          Sign In
        </LinkButton>
      </div>
    </div>
  );

  const demoAskPanel = (
    <div className="p-4 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-indigo-300" aria-hidden="true" />
          Ask AI (Demo Transcripts &amp; Metrics)
        </h3>
        <p className="text-xs text-slate-400 mt-1">
          Simulated RAG answers grounded in Atelier Hair Studio&apos;s demo data.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {[
          "Who prefers ammonia-free gloss?",
          "How much revenue in 7 days?",
          "What is on today's schedule?",
        ].map((sampleQ) => (
          <button
            key={sampleQ}
            type="button"
            onClick={() => handleAskSubmit(sampleQ)}
            className="text-xs px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/25 transition-colors cursor-pointer"
          >
            {sampleQ}
          </button>
        ))}
      </div>

      <div className="space-y-3 max-h-80 overflow-y-auto scrollbar-hide">
        {askLog.map((entry) => (
          <div
            key={entry.id}
            className="rounded-xl p-3 bg-[#182034] border border-slate-700/80 space-y-1.5"
          >
            <p className="text-xs font-semibold text-indigo-300">
              Q: {entry.q}
            </p>
            <p className="text-xs text-slate-200 leading-relaxed">{entry.a}</p>
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleAskSubmit(askQuestion);
        }}
        className="flex items-center gap-2"
      >
        <div className="flex-1 min-w-0">
          <Input
            value={askQuestion}
            onChange={(e) => setAskQuestion(e.target.value)}
            placeholder="Ask a demo question..."
            aria-label="Ask demo question"
          />
        </div>
        <Button type="submit" variant="primary" size="md">
          Ask
        </Button>
      </form>
    </div>
  );

  return (
    <>
      <OwnerWorkspaceShell
        shopName={DEMO_SHOP_INFO.name}
        shopSlug={DEMO_SHOP_INFO.slug}
        shopTimezone={DEMO_SHOP_TIMEZONE}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        counts={{
          services: DEMO_SERVICES.length,
          stylists: DEMO_STYLISTS.length,
          promos: DEMO_PROMOS.length,
          calls: callSummaries.length,
          pendingTimeOff: timeOffRequests.length,
          auditEvents: auditEvents.length,
        }}
        cabHref="/s/atelier-studio/cab"
        employeeHref="/employee/atelier-studio"
        chatHref="/s/atelier-studio/chat"
        authActionLabel="Sign In to Manage Your Shop"
        authActionType="sign-in"
        authActionHref="/sign-in"
        todayBookingsCount={demoSchedule.bookings.length}
        periodBookingsTotal={activeAnalytics.bookings_total}
        bookingsDeltaPercent={activeAnalytics.bookings_delta}
        estimatedRevenueCents={activeAnalytics.estimated_revenue_cents}
        completedCount={activeAnalytics.completed_count}
        noShowRate={activeAnalytics.no_show_rate}
        noShowCount={activeAnalytics.no_show_count}
        activeStaffCount={DEMO_STYLISTS.filter((s) => s.active).length}
        pendingTimeOffCount={timeOffRequests.length}
        demoBanner={demoBanner}
        messages={messages}
        inputValue={inputValue}
        onInputChange={setInputValue}
        onSendMessage={handleSendChat}
        chatLoading={chatLoading}
        quickActions={quickActions}
        onChipClick={handleSendChat}
        askContent={demoAskPanel}
      >
        {activeSection === "overview" && (
          <div className="space-y-6">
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
              onPrevDay={() =>
                setScheduleDate((d) => addDaysToDateString(d, -1))
              }
              onNextDay={() =>
                setScheduleDate((d) => addDaysToDateString(d, 1))
              }
              onStyleFilterChange={setStyleFilter}
              onSelectBooking={setSelectedBooking}
              onDownloadIcs={handleDownloadScheduleIcs}
              onReschedule={() => showReadOnlyToast()}
              onCancel={() => showReadOnlyToast()}
            />

            <AnalyticsDashboard
              range={analyticsRange}
              summary={activeAnalytics}
              loading={false}
              aiInsights={aiInsights}
              aiLoading={aiLoading}
              aiError={null}
              onChangeRange={setAnalyticsRange}
              onFetchAiInsights={handleGenerateInsights}
            />

            <CallSummariesSection
              summaries={callSummaries}
              loading={false}
              expanded={callExpanded}
              shopTimezone={DEMO_SHOP_TIMEZONE}
              onToggleExpanded={() => setCallExpanded((v) => !v)}
              onRefresh={() =>
                showReadOnlyToast(
                  "Sample call summaries are up to date in demo mode."
                )
              }
            />
          </div>
        )}

        {activeSection === "schedule" && (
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
            onDownloadIcs={handleDownloadScheduleIcs}
            onReschedule={() => showReadOnlyToast()}
            onCancel={() => showReadOnlyToast()}
          />
        )}

        {activeSection === "analytics" && (
          <AnalyticsDashboard
            range={analyticsRange}
            summary={activeAnalytics}
            loading={false}
            aiInsights={aiInsights}
            aiLoading={aiLoading}
            aiError={null}
            onChangeRange={setAnalyticsRange}
            onFetchAiInsights={handleGenerateInsights}
          />
        )}

        {activeSection === "services" && (
          <Card className="p-6">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
                  <Scissors
                    className="w-4 h-4 text-indigo-300"
                    aria-hidden="true"
                  />
                  Current services
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click a booking badge to inspect upcoming appointments (EST).
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => showReadOnlyToast()}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add
              </Button>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {DEMO_SERVICES.map((service) => (
                <div
                  key={service.id}
                  className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 hover:border-slate-600 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-50 truncate">
                        {service.name}
                      </p>
                      <p className="text-xs text-slate-300 flex items-center gap-2 mt-1">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                          {service.duration_minutes} min
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5 text-emerald-300 font-medium tabular-nums">
                          <DollarSign className="w-3.5 h-3.5" aria-hidden="true" />
                          {formatMoney(service.price_cents)}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <ServiceBookingBadge
                        count={DEMO_SERVICE_BOOKING_COUNTS[service.id] ?? 0}
                        onClick={() => setModalServiceId(service.id)}
                      />
                      <button
                        type="button"
                        onClick={() => showReadOnlyToast()}
                        aria-label={`Edit ${service.name}`}
                        className="p-1.5 rounded-lg bg-[#111726] border border-slate-700/80 text-slate-300 hover:text-indigo-300 hover:border-indigo-500/40 transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => showReadOnlyToast()}
                        aria-label={`Delete ${service.name}`}
                        className="p-1.5 rounded-lg bg-[#111726] border border-slate-700/80 text-slate-300 hover:text-rose-300 hover:border-rose-500/40 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {activeSection === "stylists" && (
          <Card className="p-6">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
                  <Users
                    className="w-4 h-4 text-indigo-300"
                    aria-hidden="true"
                  />
                  Current stylists
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Shift windows in America/New_York (EST).
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => showReadOnlyToast()}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add
              </Button>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {DEMO_STYLISTS.map((stylist) => (
                <div
                  key={stylist.id}
                  className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 hover:border-slate-600 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-50">
                          {stylist.name}
                        </p>
                        <Badge variant="success">Active</Badge>
                      </div>
                      <p className="text-xs text-slate-300 flex items-center gap-1.5 mt-1.5 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                        {stylist.work_start}–{stylist.work_end} EST
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        {stylist.specialties.join(", ")}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => showReadOnlyToast()}
                          aria-label={`Edit ${stylist.name} hours`}
                          className="p-1.5 rounded-lg bg-[#111726] border border-slate-700/80 text-slate-300 hover:text-indigo-300 transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => showReadOnlyToast()}
                          aria-label={`Delete ${stylist.name}`}
                          className="p-1.5 rounded-lg bg-[#111726] border border-slate-700/80 text-slate-300 hover:text-rose-300 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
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
          </Card>
        )}

        {activeSection === "promos" && (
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

        {activeSection === "calls" && (
          <CallSummariesSection
            summaries={callSummaries}
            loading={false}
            expanded={true}
            shopTimezone={DEMO_SHOP_TIMEZONE}
            onToggleExpanded={() => setCallExpanded((v) => !v)}
            onRefresh={() =>
              showReadOnlyToast(
                "Sample call summaries are up to date in demo mode."
              )
            }
          />
        )}

        {activeSection === "customers" && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <CustomerLookupCard
                identity={lookupIdentity}
                loading={false}
                error={lookupError}
                profile={lookupProfile}
                shopTimezone={DEMO_SHOP_TIMEZONE}
                quickLookupPresets={DEMO_CUSTOMER_PRESETS}
                onIdentityChange={setLookupIdentity}
                onSearch={handleCustomerSearch}
              />

              <TimeOffApprovalCard
                requests={timeOffRequests}
                stylists={DEMO_STYLISTS}
                loading={false}
                reviewLoading={null}
                onRefresh={() =>
                  showReadOnlyToast(
                    "Demo time-off queue is static in read-only mode."
                  )
                }
                onApprove={() => showReadOnlyToast()}
                onReject={() => showReadOnlyToast()}
              />
            </div>

            <Card className="p-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Shop Info
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block">Name</span>
                  <span className="text-slate-50 font-medium mt-0.5 block">
                    {DEMO_SHOP_INFO.name}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Slug</span>
                  <span className="text-indigo-300 font-mono mt-0.5 block">
                    {DEMO_SHOP_INFO.slug}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Phone</span>
                  <span className="text-slate-50 font-medium mt-0.5 block">
                    {DEMO_SHOP_INFO.phone}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Timezone</span>
                  <span className="text-slate-50 font-medium mt-0.5 block">
                    {DEMO_SHOP_TIMEZONE.replace("_", " ")}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Category</span>
                  <span className="text-slate-50 font-medium capitalize mt-0.5 block">
                    {DEMO_SHOP_INFO.category}
                  </span>
                </div>
              </div>
            </Card>
          </div>
        )}

        {activeSection === "audit" && (
          <AuditLogPanel
            events={auditEvents}
            shopTimezone={DEMO_SHOP_TIMEZONE}
            onRefresh={() =>
              showReadOnlyToast(
                "Sample audit trail matches current Atelier Hair Studio demo activity."
              )
            }
          />
        )}
      </OwnerWorkspaceShell>

      <ServiceBookingsModal
        open={modalServiceId !== null}
        serviceName={modalService?.name || "Service"}
        bookings={modalBookings}
        loading={false}
        shopTimezone={DEMO_SHOP_TIMEZONE}
        onDownloadIcs={handleDownloadServiceBookingIcs}
        onClose={() => setModalServiceId(null)}
      />

      {demoNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-md bg-[#182034] border border-amber-500/40 rounded-2xl px-4 py-3 shadow-2xl flex items-center gap-3"
        >
          <AlertCircle
            className="w-4 h-4 text-amber-300 shrink-0"
            aria-hidden="true"
          />
          <p className="text-xs text-slate-100">{demoNotice}</p>
          <button
            type="button"
            onClick={() => setDemoNotice(null)}
            aria-label="Dismiss notice"
            className="text-slate-400 hover:text-slate-50 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
