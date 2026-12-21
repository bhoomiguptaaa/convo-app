"use client";

import React from "react";
import { Calendar, X } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import type { ServiceBooking } from "@/hooks/useOwnerServiceBookings";
import {
  formatDateInTimeZone,
  formatTimeInTimeZone,
  getTimeZoneShortLabel,
  normalizeTimeZone,
} from "@/lib/timezone";

interface ServiceBookingsModalProps {
  open: boolean;
  serviceName: string;
  bookings: ServiceBooking[];
  loading: boolean;
  shopTimezone?: string;
  onDownloadIcs?: (booking: ServiceBooking) => void;
  onClose: () => void;
}

export function ServiceBookingsModal({
  open,
  serviceName,
  bookings,
  loading,
  shopTimezone,
  onDownloadIcs,
  onClose,
}: ServiceBookingsModalProps) {
  if (!open) return null;
  const safeBookings = Array.isArray(bookings) ? bookings : [];
  const activeTimeZone = normalizeTimeZone(shopTimezone);
  const tzLabel = getTimeZoneShortLabel(activeTimeZone);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 overlay">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="service-bookings-modal-title"
        className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-2xl w-full relative max-h-[80vh] flex flex-col"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close service bookings dialog"
          className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="mb-4 pr-8">
          <h3
            id="service-bookings-modal-title"
            className="text-lg font-semibold text-slate-50"
          >
            {serviceName}
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Upcoming bookings (next 7 days · {tzLabel})
          </p>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2.5 scrollbar-hide">
          {loading ? (
            <div className="text-sm text-slate-300 text-center py-8">
              <div className="spinner mx-auto mb-2" aria-hidden="true" />
              Loading...
            </div>
          ) : safeBookings.length === 0 ? (
            <div className="text-sm text-slate-400 text-center py-8">
              No bookings found
            </div>
          ) : (
            safeBookings.map((booking) => {
              const dateStr = formatDateInTimeZone(
                booking.start_time,
                activeTimeZone,
                {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                }
              );
              const timeStr = `${formatTimeInTimeZone(
                booking.start_time,
                activeTimeZone
              )} - ${formatTimeInTimeZone(
                booking.end_time,
                activeTimeZone
              )} ${tzLabel}`;

              return (
                <div
                  key={booking.id}
                  className="rounded-xl p-3.5 bg-[#182034] border border-slate-700/80"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="text-sm font-medium text-slate-50">
                          {booking.customer_name || "Guest"}
                        </p>
                        <Badge
                          variant={
                            booking.status === "CONFIRMED"
                              ? "success"
                              : "warning"
                          }
                        >
                          {booking.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-300 mb-1">
                        {dateStr} · {timeStr}
                      </p>
                      <p className="text-xs text-slate-400">
                        Stylist: {booking.stylist_name}
                      </p>
                      {booking.customer_email && (
                        <p className="text-xs text-slate-400 mt-1">
                          {booking.customer_email}
                        </p>
                      )}
                      {booking.customer_phone && (
                        <p className="text-xs text-slate-400">
                          {booking.customer_phone}
                        </p>
                      )}
                    </div>
                    {onDownloadIcs &&
                      (booking.status === "CONFIRMED" ||
                        booking.status === "HOLD") && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => onDownloadIcs(booking)}
                          className="shrink-0"
                        >
                          <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add to Calendar (.ics)</span>
                        </Button>
                      )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

interface ServiceBookingBadgeProps {
  count: number;
  onClick: () => void;
}

export function ServiceBookingBadge({
  count,
  onClick,
}: ServiceBookingBadgeProps) {
  return (
    <button
      type="button"
      onClick={() => count > 0 && onClick()}
      disabled={count === 0}
      className={`text-xs px-2.5 py-1 rounded-full transition-colors ${
        count > 0
          ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/25 cursor-pointer"
          : "bg-[#182034] border border-slate-700/80 text-slate-400 cursor-default"
      }`}
    >
      {count > 0 ? `${count} booking${count === 1 ? "" : "s"}` : "none"}
    </button>
  );
}
