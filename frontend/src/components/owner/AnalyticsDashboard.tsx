"use client";

import React from "react";
import {
  AlertCircle,
  BarChart3,
  Brain,
  DollarSign,
  Lightbulb,
  Moon,
  RefreshCw,
  Scissors,
  Sparkles,
  Sun,
  Sunset,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  SegmentedControl,
  type SegmentedOption,
} from "@/components/ui";
import type { AIInsights, AnalyticsSummary } from "@/lib/owner-types";
import { formatMoney } from "@/lib/owner-utils";

type AnalyticsRange = "7d" | "30d";

const RANGE_OPTIONS: readonly SegmentedOption<AnalyticsRange>[] = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
];

interface AnalyticsDashboardProps {
  range: AnalyticsRange;
  summary: AnalyticsSummary | null;
  loading: boolean;
  aiInsights: AIInsights | null;
  aiLoading: boolean;
  aiError: string | null;
  onChangeRange: (range: AnalyticsRange) => void;
  onFetchAiInsights: () => void;
}

export function AnalyticsDashboard({
  range,
  summary,
  loading,
  aiInsights,
  aiLoading,
  aiError,
  onChangeRange,
  onFetchAiInsights,
}: AnalyticsDashboardProps) {
  const byService = Array.isArray(summary?.by_service) ? summary.by_service : [];
  const byStylist = Array.isArray(summary?.by_stylist) ? summary.by_stylist : [];
  const timeDist = summary?.time_distribution ?? {
    morning: 0,
    afternoon: 0,
    evening: 0,
  };
  const bookingsDelta = Number(summary?.bookings_delta ?? 0);
  const noShowRate = Number(summary?.no_show_rate ?? 0);
  const noShowRateDelta = Number(summary?.no_show_rate_delta ?? 0);

  return (
    <Card className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-50">
            Analytics Overview
          </h2>
        </div>

        <SegmentedControl
          options={RANGE_OPTIONS}
          value={range}
          onChange={onChangeRange}
          ariaLabel="Analytics date range"
          size="sm"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-sm text-slate-300 gap-3">
          <div className="spinner w-5 h-5" aria-hidden="true" />
          <span>Loading analytics...</span>
        </div>
      ) : summary ? (
        <>
          {/* Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#182034] border border-slate-700/80 p-4">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-medium text-slate-400">
                  Total Bookings
                </span>
                {bookingsDelta !== 0 && (
                  <span
                    className={`text-xs font-medium inline-flex items-center gap-0.5 ${
                      bookingsDelta > 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {bookingsDelta > 0 ? (
                      <TrendingUp className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="w-3 h-3" aria-hidden="true" />
                    )}
                    {Math.abs(bookingsDelta).toFixed(1)}%
                  </span>
                )}
              </div>
              <p className="text-2xl font-semibold text-slate-50 tabular-nums">
                {summary.bookings_total ?? 0}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                vs {summary.prev_bookings_total ?? 0} prev
              </p>
            </div>

            <div className="rounded-xl bg-[#182034] border border-slate-700/80 p-4">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-medium text-slate-400">
                  Est. Revenue
                </span>
                <DollarSign className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              </div>
              <p className="text-2xl font-semibold text-emerald-300 tabular-nums">
                {formatMoney(summary.estimated_revenue_cents ?? 0)}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                from {summary.completed_count ?? 0} completed
              </p>
            </div>

            <div className="rounded-xl bg-[#182034] border border-slate-700/80 p-4">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-medium text-slate-400">
                  No-Show Rate
                </span>
                {noShowRateDelta !== 0 && (
                  <span
                    className={`text-xs font-medium inline-flex items-center gap-0.5 ${
                      noShowRateDelta < 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {noShowRateDelta < 0 ? (
                      <TrendingDown className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <TrendingUp className="w-3 h-3" aria-hidden="true" />
                    )}
                    {Math.abs(noShowRateDelta).toFixed(1)}%
                  </span>
                )}
              </div>
              <p
                className={`text-2xl font-semibold tabular-nums ${
                  noShowRate > 15 ? "text-rose-300" : "text-slate-50"
                }`}
              >
                {noShowRate.toFixed(1)}%
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {summary.no_show_count ?? 0} no-shows
              </p>
            </div>

            <div className="rounded-xl bg-[#182034] border border-slate-700/80 p-4">
              <span className="text-xs font-medium text-slate-400 mb-2 block">
                Peak Hours
              </span>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 mt-2">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Sun className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  AM: {timeDist.morning}
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Sunset className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                  PM: {timeDist.afternoon}
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Moon className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
                  Eve: {timeDist.evening}
                </span>
              </div>
            </div>
          </div>

          {/* Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {byService.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Scissors className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                  By Service
                </h3>
                <div className="space-y-2">
                  {byService.slice(0, 5).map((svc) => (
                    <div
                      key={svc.service_id}
                      className="rounded-xl bg-[#182034] border border-slate-700/80 p-3"
                    >
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-xs font-medium text-slate-50 truncate">
                          {svc.service_name}
                        </span>
                        <span className="text-xs text-slate-300 tabular-nums shrink-0">
                          {svc.bookings} bookings
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 mt-1 text-xs text-slate-400">
                        <span>{svc.completed} completed</span>
                        <span
                          className={
                            svc.no_show_rate > 20 ? "text-rose-300" : ""
                          }
                        >
                          {svc.no_shows} no-shows
                        </span>
                        <span className="text-emerald-300 font-medium tabular-nums">
                          {formatMoney(svc.estimated_revenue_cents)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {byStylist.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                  By Stylist
                </h3>
                <div className="space-y-2">
                  {byStylist.map((sty) => (
                    <div
                      key={sty.stylist_id}
                      className="rounded-xl bg-[#182034] border border-slate-700/80 p-3"
                    >
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-xs font-medium text-slate-50 truncate">
                          {sty.stylist_name}
                        </span>
                        <span className="text-xs text-slate-300 tabular-nums shrink-0">
                          {sty.bookings} bookings
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 mt-1 text-xs text-slate-400">
                        <span>{sty.completed} completed</span>
                        <span>{sty.no_shows} no-shows</span>
                        <span
                          className={
                            sty.acknowledgement_rate >= 80
                              ? "text-emerald-300"
                              : "text-amber-300"
                          }
                        >
                          {sty.acknowledgement_rate.toFixed(0)}% ack rate
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* AI Insights Section */}
          <div className="border-t border-slate-800/90 pt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
                <Brain className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                AI Insights
              </h3>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onFetchAiInsights}
                disabled={aiLoading}
              >
                {aiLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                    <span>Generate Insights</span>
                  </>
                )}
              </Button>
            </div>

            {aiError && (
              <div
                role="alert"
                className="rounded-xl p-3 bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{aiError}</span>
              </div>
            )}

            {aiInsights && (
              <div className="space-y-4">
                {Array.isArray(aiInsights.executive_summary) &&
                  aiInsights.executive_summary.length > 0 && (
                    <div className="rounded-xl p-4 bg-[#182034] border border-indigo-500/30">
                      <h4 className="text-xs font-semibold text-indigo-300 mb-2">
                        Summary
                      </h4>
                      <ul className="text-xs text-slate-200 space-y-1.5">
                        {aiInsights.executive_summary.map((s, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-indigo-300 mt-0.5">•</span>
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                {Array.isArray(aiInsights.anomalies) &&
                  aiInsights.anomalies.length > 0 && (
                    <div className="rounded-xl p-4 bg-[#182034] border border-amber-500/30">
                      <h4 className="text-xs font-semibold text-amber-300 mb-2 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Anomalies Detected</span>
                      </h4>
                      <div className="space-y-2">
                        {aiInsights.anomalies.map((a, i) => (
                          <div key={i} className="text-xs text-slate-200">
                            <span
                              className={
                                a.direction === "increase"
                                  ? "text-emerald-300 font-medium"
                                  : "text-rose-300 font-medium"
                              }
                            >
                              {a.direction === "increase" ? "↑" : "↓"} {a.metric}
                            </span>
                            : {a.value}
                            {Array.isArray(a.likely_causes) &&
                              a.likely_causes.length > 0 && (
                                <span className="text-slate-400 ml-1">
                                  (Possible: {a.likely_causes.join(", ")})
                                </span>
                              )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {Array.isArray(aiInsights.insights) &&
                  aiInsights.insights.length > 0 && (
                    <div className="space-y-2">
                      {aiInsights.insights.map((ins, i) => (
                        <div
                          key={i}
                          className="rounded-xl p-3 bg-[#182034] border border-slate-700/80"
                        >
                          <div className="flex items-center gap-2 mb-1">
                            <Lightbulb
                              className="w-3.5 h-3.5 text-amber-300"
                              aria-hidden="true"
                            />
                            <span className="text-xs font-semibold text-slate-50">
                              {ins.title}
                            </span>
                            <Badge
                              variant={
                                ins.confidence === "high"
                                  ? "success"
                                  : ins.confidence === "medium"
                                    ? "warning"
                                    : "neutral"
                              }
                            >
                              {ins.confidence}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-300">{ins.explanation}</p>
                        </div>
                      ))}
                    </div>
                  )}

                {Array.isArray(aiInsights.recommendations) &&
                  aiInsights.recommendations.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-emerald-300">
                        Recommendations
                      </h4>
                      {aiInsights.recommendations.map((rec, i) => (
                        <div
                          key={i}
                          className="rounded-xl p-3 bg-[#182034] border border-emerald-500/25"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1">
                              <p className="text-xs font-medium text-slate-50">
                                {rec.action}
                              </p>
                              <p className="text-xs text-slate-400 mt-1">
                                Expected: {rec.expected_impact}
                              </p>
                            </div>
                            <Badge
                              variant={
                                rec.risk === "low"
                                  ? "success"
                                  : rec.risk === "medium"
                                    ? "warning"
                                    : "danger"
                              }
                            >
                              {rec.risk} risk
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                {Array.isArray(aiInsights.questions_for_owner) &&
                  aiInsights.questions_for_owner.length > 0 && (
                    <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80">
                      <h4 className="text-xs font-semibold text-slate-300 mb-2">
                        Questions to Consider
                      </h4>
                      <ul className="text-xs text-slate-400 space-y-1">
                        {aiInsights.questions_for_owner.map((q, i) => (
                          <li key={i}>• {q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
              </div>
            )}

            {!aiInsights && !aiLoading && !aiError && (
              <p className="text-xs text-slate-400 text-center py-3">
                Click &quot;Generate Insights&quot; to get AI-powered analysis of your business data.
              </p>
            )}
          </div>
        </>
      ) : (
        <p className="text-xs text-slate-400 text-center py-8">
          No data available for the selected period.
        </p>
      )}
    </Card>
  );
}

export default AnalyticsDashboard;
