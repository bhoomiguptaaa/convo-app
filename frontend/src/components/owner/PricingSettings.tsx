"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, DollarSign, Edit2, X } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import { apiFetch, isApiError } from "@/lib/api";

function extractErrorMessage(err: unknown, fallback: string): string {
  if (isApiError(err) && err.detail) return err.detail;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

interface PricingSettingsData {
  id: number;
  shop_id: number;
  per_mile_rate: number;
  rounding_step: number;
  minimum_fare: number;
  currency: string;
  vehicle_multipliers: Record<string, number>;
  active: boolean;
}

interface PricingSettingsProps {
  slug: string;
}

export function PricingSettings({ slug }: PricingSettingsProps) {
  const [pricing, setPricing] = useState<PricingSettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [newRate, setNewRate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const fetchPricing = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<PricingSettingsData>(
        `/s/${slug}/owner/cab/pricing`
      );
      setPricing(data);
      setNewRate(data.per_mile_rate.toString());
    } catch (err: unknown) {
      console.error("Error fetching pricing:", err);
      setError(extractErrorMessage(err, "Failed to load pricing"));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    fetchPricing();
  }, [fetchPricing]);

  const handleSave = async () => {
    if (!newRate || isNaN(parseFloat(newRate))) {
      setError("Please enter a valid rate");
      return;
    }

    const rate = parseFloat(newRate);
    if (rate < 0.5 || rate > 50) {
      setError("Rate must be between $0.50 and $50.00");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await apiFetch<PricingSettingsData>(
        `/s/${slug}/owner/cab/pricing/rate`,
        {
          method: "PATCH",
          body: { per_mile_rate: rate },
        }
      );
      setPricing(updated);
      setEditing(false);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err: unknown) {
      console.error("Error updating pricing:", err);
      setError(extractErrorMessage(err, "Failed to update pricing"));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (pricing) {
      setNewRate(pricing.per_mile_rate.toString());
    }
    setEditing(false);
    setError(null);
  };

  if (loading) {
    return (
      <Card className="p-6">
        <div className="animate-pulse space-y-3">
          <div className="h-4 bg-[#182034] rounded w-1/3" />
          <div className="h-10 bg-[#182034] rounded w-1/2" />
        </div>
      </Card>
    );
  }

  if (!pricing) {
    return null;
  }

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <DollarSign className="w-5 h-5 text-indigo-300" aria-hidden="true" />
          <h3 className="font-semibold text-slate-50">Pricing Settings</h3>
        </div>
        {!editing && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setEditing(true)}
            aria-label="Edit per mile rate"
          >
            <Edit2 className="w-4 h-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Pricing updated successfully!</span>
        </div>
      )}

      <div className="space-y-4">
        <div>
          <p className="text-xs font-medium text-slate-300 mb-2">
            Per Mile Rate
          </p>
          {editing ? (
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <Input
                  type="number"
                  value={newRate}
                  onChange={(e) => setNewRate(e.target.value)}
                  step="0.25"
                  min="0.5"
                  max="50"
                  placeholder="4.00"
                  aria-label="Per mile rate in USD"
                />
              </div>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleSave}
                disabled={saving}
                aria-label="Save per mile rate"
              >
                {saving ? "..." : <Check className="w-4 h-4" aria-hidden="true" />}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={handleCancel}
                disabled={saving}
                aria-label="Cancel editing rate"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <div className="px-4 py-3 rounded-xl bg-[#182034] border border-slate-700/80">
              <p className="text-2xl font-bold text-indigo-300 tabular-nums">
                ${pricing.per_mile_rate.toFixed(2)}
                <span className="text-sm text-slate-300 font-normal ml-2">
                  per mile
                </span>
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800/90">
          <div>
            <p className="text-xs text-slate-400 mb-1">Rounding</p>
            <p className="text-sm font-medium text-slate-50 tabular-nums">
              ${pricing.rounding_step.toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400 mb-1">Min Fare</p>
            <p className="text-sm font-medium text-slate-50 tabular-nums">
              ${pricing.minimum_fare.toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400 mb-1">Currency</p>
            <p className="text-sm font-medium text-slate-50">
              {pricing.currency}
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-800/90">
          <p className="text-xs text-slate-400 mb-2">Vehicle Multipliers</p>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(pricing.vehicle_multipliers).map(([type, mult]) => (
              <div
                key={type}
                className="px-3 py-2 rounded-xl bg-[#182034] border border-slate-700/80 text-xs"
              >
                <p className="text-slate-300 mb-1">{type.replace("_", " ")}</p>
                <p className="font-semibold text-slate-50 tabular-nums">
                  {mult}x
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

export default PricingSettings;
