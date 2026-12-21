"use client";

import React from "react";
import { AlertCircle, Search, User } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import type { CustomerProfile } from "@/hooks/useOwnerCustomerLookup";

interface CustomerLookupCardProps {
  identity: string;
  loading: boolean;
  error: string | null;
  profile: CustomerProfile | null;
  onIdentityChange: (value: string) => void;
  onSearch: () => void;
}

export function CustomerLookupCard({
  identity,
  loading,
  error,
  profile,
  onIdentityChange,
  onSearch,
}: CustomerLookupCardProps) {
  return (
    <Card className="p-6">
      <h2 className="text-sm font-semibold text-slate-50 mb-1 flex items-center gap-2">
        <Search className="w-4 h-4 text-indigo-300" aria-hidden="true" />
        Customer lookup
      </h2>
      <p className="text-xs text-slate-400 mb-4">
        Quick profile by email or phone.
      </p>

      <div className="flex gap-2">
        <div className="flex-1 min-w-0">
          <Input
            type="text"
            value={identity}
            onChange={(e) => onIdentityChange(e.target.value)}
            placeholder="Email or phone number"
            aria-label="Customer email or phone lookup"
            onKeyDown={(e) => e.key === "Enter" && onSearch()}
          />
        </div>
        <Button
          type="button"
          variant="primary"
          size="md"
          onClick={onSearch}
          disabled={!identity.trim() || loading}
          loading={loading}
        >
          <Search className="w-3.5 h-3.5" aria-hidden="true" />
          Search
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-300 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      {profile && (
        <div className="mt-4 rounded-xl p-4 bg-[#182034] border border-slate-700/80 text-xs text-slate-200 space-y-2.5">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
              Customer
            </span>
            <span className="font-medium text-slate-50">
              {profile.name || profile.email || profile.phone || "Guest"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Preferred stylist</span>
            <span className="font-medium text-slate-50">
              {profile.preferred_stylist || "—"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Last service</span>
            <span className="font-medium text-slate-50">
              {profile.last_service || "—"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Average spend</span>
            <span className="font-semibold text-indigo-300 tabular-nums">
              ${(profile.average_spend_cents / 100).toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Total bookings</span>
            <span className="font-medium text-slate-50 tabular-nums">
              {profile.total_bookings}
            </span>
          </div>
          {profile.last_booking_at && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Last visit</span>
              <span className="font-medium text-slate-50">
                {new Date(profile.last_booking_at).toLocaleDateString()}
              </span>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default CustomerLookupCard;
