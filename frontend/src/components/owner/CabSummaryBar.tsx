"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Car,
  CheckCircle,
  Clock,
  DollarSign,
  Loader2,
  TrendingUp,
  XCircle,
} from "lucide-react";
import {
  KpiCard,
  SegmentedControl,
  type SegmentedOption,
} from "@/components/ui";
import { apiFetch, isApiError } from "@/lib/api";

interface SummaryData {
  total_rides: number;
  confirmed_revenue: number;
  upcoming_revenue: number;
  avg_ride_price: number;
  acceptance_rate: number;
  cancellation_rate: number;
}

interface SummaryResponse {
  data: SummaryData;
  status: string;
  range_days: number;
}

type RangeType = "7d" | "30d";

const RANGE_OPTIONS: readonly SegmentedOption<RangeType>[] = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
];

interface CabSummaryBarProps {
  slug: string;
  className?: string;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatCurrencyPrecise(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatPercentage(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function CabSummaryBar({ slug, className = "" }: CabSummaryBarProps) {
  const [range, setRange] = useState<RangeType>("7d");
  const [data, setData] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response: SummaryResponse = await apiFetch(
        `/s/${slug}/owner/cab/summary?range=${range}`
      );
      setData(response.data);
    } catch (err) {
      console.error("Error fetching cab summary:", err);
      if (isApiError(err)) {
        setError(err.detail?.toString() || "Failed to load summary");
      } else {
        setError("Failed to load summary");
      }
      setData({
        total_rides: 0,
        confirmed_revenue: 0,
        upcoming_revenue: 0,
        avg_ride_price: 0,
        acceptance_rate: 0,
        cancellation_rate: 0,
      });
    } finally {
      setLoading(false);
    }
  }, [slug, range]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const rangeLabel = range === "7d" ? "Last 7 days" : "Last 30 days";

  return (
    <div className={`mb-6 ${className}`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-indigo-300" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-50">
            Business Overview
          </h2>
          {loading && (
            <Loader2 className="w-4 h-4 text-indigo-300 animate-spin" aria-hidden="true" />
          )}
        </div>

        <SegmentedControl
          options={RANGE_OPTIONS}
          value={range}
          onChange={setRange}
          ariaLabel="Cab summary date range"
          size="sm"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard
          icon={<Car className="w-4 h-4" aria-hidden="true" />}
          label="Total Rides"
          value={loading || !data ? "—" : data.total_rides}
          hint={rangeLabel}
        />

        <KpiCard
          icon={<DollarSign className="w-4 h-4" aria-hidden="true" />}
          label="Confirmed Revenue"
          value={loading || !data ? "—" : formatCurrency(data.confirmed_revenue)}
          delta="Completed"
          deltaVariant="success"
        />

        <KpiCard
          icon={<Clock className="w-4 h-4" aria-hidden="true" />}
          label="Upcoming Revenue"
          value={loading || !data ? "—" : formatCurrency(data.upcoming_revenue)}
          delta="Confirmed rides"
          deltaVariant="neutral"
        />

        <KpiCard
          icon={<TrendingUp className="w-4 h-4" aria-hidden="true" />}
          label="Avg Ride Price"
          value={loading || !data ? "—" : formatCurrencyPrecise(data.avg_ride_price)}
          hint="Per ride"
        />

        <KpiCard
          icon={<CheckCircle className="w-4 h-4" aria-hidden="true" />}
          label="Acceptance Rate"
          value={loading || !data ? "—" : formatPercentage(data.acceptance_rate)}
          deltaVariant={
            data && data.acceptance_rate >= 80
              ? "success"
              : data && data.acceptance_rate >= 50
                ? "warning"
                : "danger"
          }
          hint="Bookings accepted"
        />

        <KpiCard
          icon={<XCircle className="w-4 h-4" aria-hidden="true" />}
          label="Cancellation Rate"
          value={
            loading || !data ? "—" : formatPercentage(data.cancellation_rate)
          }
          deltaVariant={
            data && data.cancellation_rate <= 10
              ? "success"
              : data && data.cancellation_rate <= 25
                ? "warning"
                : "danger"
          }
          hint="Bookings cancelled"
        />
      </div>
    </div>
  );
}

export default CabSummaryBar;
