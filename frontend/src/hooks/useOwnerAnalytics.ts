/**
 * Hook for managing analytics data
 * Extracted from legacy /owner/page.tsx
 */

import { useState, useCallback } from "react";
import type { AnalyticsSummary, AIInsights } from "@/lib/owner-types";
import { getApiBase } from "@/lib/owner-utils";
import { useGetAuthToken } from "@/lib/api.client";

const API_BASE = getApiBase();

export type AnalyticsRange = "7d" | "30d";

export function useOwnerAnalytics(shopSlug?: string) {
  const getAuthToken = useGetAuthToken();
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // AI Insights
  const [aiInsights, setAiInsights] = useState<AIInsights | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const getEndpoint = useCallback((path: string) => {
    if (shopSlug) {
      return `${API_BASE}/s/${shopSlug}${path}`;
    }
    return `${API_BASE}${path}`;
  }, [shopSlug]);

  const fetchSummary = useCallback(async (rangeValue: AnalyticsRange = range) => {
    if (!shopSlug) return;
    
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Not authenticated");
        setLoading(false);
        return;
      }
      const res = await fetch(getEndpoint(`/owner/analytics/summary?range=${rangeValue}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const raw = (await res.json()) as Record<string, unknown>;
        const rawTimeDist = raw.time_distribution as Partial<AnalyticsSummary["time_distribution"]> | undefined;
        const data: AnalyticsSummary = {
          range_days: Number(raw.range_days ?? (rangeValue === "30d" ? 30 : 7)),
          start_date: String(raw.start_date ?? ""),
          end_date: String(raw.end_date ?? ""),
          bookings_total: Number(raw.bookings_total ?? raw.total_bookings ?? 0),
          completed_count: Number(raw.completed_count ?? raw.confirmed_bookings ?? 0),
          no_show_count: Number(raw.no_show_count ?? 0),
          cancellation_count: Number(raw.cancellation_count ?? 0),
          no_show_rate: Number(raw.no_show_rate ?? 0),
          estimated_revenue_cents: Number(raw.estimated_revenue_cents ?? raw.total_revenue_cents ?? 0),
          by_service: Array.isArray(raw.by_service) ? raw.by_service : [],
          by_stylist: Array.isArray(raw.by_stylist) ? raw.by_stylist : [],
          time_distribution: {
            morning: Number(rawTimeDist?.morning ?? 0),
            afternoon: Number(rawTimeDist?.afternoon ?? 0),
            evening: Number(rawTimeDist?.evening ?? 0),
          },
          prev_bookings_total: Number(raw.prev_bookings_total ?? 0),
          bookings_delta: Number(raw.bookings_delta ?? 0),
          prev_no_show_rate: Number(raw.prev_no_show_rate ?? 0),
          no_show_rate_delta: Number(raw.no_show_rate_delta ?? 0),
        };
        setSummary(data);
      } else {
        setError("Failed to fetch analytics");
      }
    } catch (err) {
      console.error("Failed to fetch analytics:", err);
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [range, getEndpoint, shopSlug, getAuthToken]);

  const changeRange = useCallback((newRange: AnalyticsRange) => {
    setRange(newRange);
    fetchSummary(newRange);
  }, [fetchSummary]);

  const fetchAiInsights = useCallback(async () => {
    if (!summary) return;
    
    setAiLoading(true);
    setAiError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setAiError("Not authenticated");
        setAiLoading(false);
        return;
      }
      const res = await fetch(getEndpoint("/owner/analytics/insights"), {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          analytics: summary,
          business_context: {
            business_type: "salon",
            has_deposits: false,
            has_reminders: true,
          },
        }),
      });
      if (res.ok) {
        const data: AIInsights = await res.json();
        setAiInsights(data);
      } else {
        const errData = await res.json().catch(() => ({ detail: "Unknown error" }));
        setAiError(errData.detail || "Failed to generate insights");
      }
    } catch (err) {
      console.error("Failed to fetch AI insights:", err);
      setAiError("Network error - could not reach server");
    } finally {
      setAiLoading(false);
    }
  }, [summary, getEndpoint, getAuthToken]);

  return {
    // State
    range,
    summary,
    loading,
    error,
    
    // AI State
    aiInsights,
    aiLoading,
    aiError,
    
    // Actions
    fetchSummary,
    changeRange,
    fetchAiInsights,
  };
}
