"use client";

import React, { useMemo } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  User,
  X,
} from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui";
import type {
  OwnerStylist,
  ScheduleBooking,
  ScheduleTimeOff,
} from "@/lib/owner-types";
import { ROW_HEIGHT, SLOT_MINUTES } from "@/lib/owner-types";
import {
  formatTimeLabel,
  minutesToTimeLabel,
  parseTimeToMinutes,
} from "@/lib/owner-utils";
import { getTimeZoneShortLabel, normalizeTimeZone } from "@/lib/timezone";

interface ScheduleGridProps {
  date: string;
  shopTimezone?: string;
  stylists: OwnerStylist[];
  bookings: ScheduleBooking[];
  timeOff: ScheduleTimeOff[];
  loading: boolean;
  styleFilter: string;
  selectedBooking: ScheduleBooking | null;
  onDateChange: (date: string) => void;
  onPrevDay: () => void;
  onNextDay: () => void;
  onStyleFilterChange: (filter: string) => void;
  onSelectBooking: (booking: ScheduleBooking | null) => void;
  onDownloadIcs?: (booking: ScheduleBooking) => void;
  onReschedule: (
    bookingId: string,
    stylistId: number,
    startMinutes: number
  ) => void;
  onCancel: (bookingId: string) => void;
}

export function ScheduleGrid({
  date,
  shopTimezone,
  stylists,
  bookings,
  timeOff,
  loading,
  styleFilter,
  selectedBooking,
  onDateChange,
  onPrevDay,
  onNextDay,
  onStyleFilterChange,
  onSelectBooking,
  onDownloadIcs,
  onReschedule,
  onCancel,
}: ScheduleGridProps) {
  const activeTimeZone = normalizeTimeZone(shopTimezone);
  const tzLabel = getTimeZoneShortLabel(activeTimeZone);

  const formatSlotText = (value: string) => {
    const trimmed = String(value || "").trim();
    if (/^\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
      return formatTimeLabel(trimmed.slice(0, 5));
    }
    return trimmed;
  };

  const safeStylists = useMemo(
    () => (Array.isArray(stylists) ? stylists : []),
    [stylists]
  );
  const safeBookings = Array.isArray(bookings) ? bookings : [];
  const safeTimeOff = Array.isArray(timeOff) ? timeOff : [];
  const minWidth = useMemo(
    () => 140 + (safeStylists.length || 1) * 180,
    [safeStylists]
  );

  const timeRange = useMemo(() => {
    if (safeStylists.length === 0) {
      return { start: 9 * 60, end: 19 * 60 + SLOT_MINUTES };
    }
    const start = Math.min(
      ...safeStylists.map((stylist) =>
        parseTimeToMinutes(String(stylist.work_start ?? "09:00").slice(0, 5))
      )
    );
    const end = Math.max(
      ...safeStylists.map((stylist) =>
        parseTimeToMinutes(String(stylist.work_end ?? "17:00").slice(0, 5))
      )
    );
    return { start, end: end + SLOT_MINUTES };
  }, [safeStylists]);

  const slots = useMemo(() => {
    const items: number[] = [];
    for (let m = timeRange.start; m < timeRange.end; m += SLOT_MINUTES) {
      items.push(m);
    }
    return items;
  }, [timeRange]);

  return (
    <>
      {selectedBooking && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="schedule-booking-detail-title"
            className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-md w-full relative"
          >
            <button
              type="button"
              onClick={() => onSelectBooking(null)}
              aria-label="Close booking details dialog"
              className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="mb-4 pr-8">
              <h3
                id="schedule-booking-detail-title"
                className="text-lg font-semibold text-slate-50"
              >
                Booking details
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                {selectedBooking.secondary_service_name
                  ? `${selectedBooking.service_name} + ${selectedBooking.secondary_service_name}`
                  : selectedBooking.service_name}{" "}
                · {selectedBooking.customer_name || "Guest"}
              </p>
            </div>
            {selectedBooking.preferred_style_text && (
              <p className="text-sm text-slate-200 whitespace-pre-wrap mb-4">
                {selectedBooking.preferred_style_text}
              </p>
            )}
            {selectedBooking.preferred_style_image_url && (
              <div className="rounded-xl overflow-hidden border border-slate-800/90 bg-[#090d16]">
                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic customer style reference URL */}
                <img
                  src={selectedBooking.preferred_style_image_url}
                  alt="Preferred style"
                  className="w-full max-h-64 object-cover"
                />
              </div>
            )}
            {!selectedBooking.preferred_style_text &&
              !selectedBooking.preferred_style_image_url && (
                <p className="text-sm text-slate-400">
                  No preferred style saved for this booking.
                </p>
              )}
            {onDownloadIcs && (
              <div className="mt-5 pt-4 border-t border-slate-800/90 flex justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onDownloadIcs(selectedBooking)}
                >
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add to Calendar (.ics)</span>
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-50">Schedule</h2>
              <Badge variant="accent">
                {tzLabel} · {activeTimeZone.replace("_", " ")}
              </Badge>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Drag a booking to reschedule or reassign stylists. Time off shows in rose, confirmed appointments in indigo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="w-40">
              <Input
                type="text"
                value={styleFilter}
                onChange={(e) => onStyleFilterChange(e.target.value)}
                placeholder="Filter by style"
                aria-label="Filter schedule by style note"
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onPrevDay}
              aria-label="Previous day"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </Button>
            <div className="w-40">
              <Input
                type="date"
                value={date}
                onChange={(e) => onDateChange(e.target.value)}
                aria-label="Schedule date"
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onNextDay}
              aria-label="Next day"
            >
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="mt-5 overflow-auto scrollbar-hide">
          {loading && (
            <div className="text-xs text-slate-300 mb-4 flex items-center gap-2">
              <div className="spinner w-4 h-4" aria-hidden="true" />
              <span>Loading schedule...</span>
            </div>
          )}

          <div className="flex items-center gap-4 text-xs text-slate-400 mb-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-rose-500/20 border border-rose-500/35" />
              Out of office
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-indigo-500/25 border border-indigo-400/50" />
              Appointment
            </span>
          </div>

          <div
            className="grid border border-slate-800/90 rounded-2xl overflow-hidden bg-[#090d16]"
            style={{
              minWidth,
              gridTemplateColumns: `140px repeat(${safeStylists.length || 1}, minmax(180px, 1fr))`,
              gridTemplateRows: `48px repeat(${slots.length}, ${ROW_HEIGHT}px)`,
            }}
          >
            {/* Header row */}
            <div
              className="bg-[#182034] border-b border-slate-800/90 sticky left-0 z-30 text-xs font-medium text-slate-300 flex items-center justify-center"
              style={{ gridColumn: 1 }}
            >
              <Clock className="w-3.5 h-3.5 mr-1.5 text-indigo-300" aria-hidden="true" />
              Time
            </div>
            {safeStylists.length === 0 && (
              <div className="col-span-1 bg-[#182034] border-b border-slate-800/90 text-xs text-slate-400 flex items-center justify-center">
                No stylists
              </div>
            )}
            {safeStylists.map((stylist, index) => (
              <div
                key={stylist.id}
                className="bg-[#182034] border-b border-slate-800/90 border-l border-slate-800/90 text-xs font-semibold text-slate-50 flex items-center justify-center px-2"
                style={{ gridColumn: index + 2 }}
              >
                <User className="w-3.5 h-3.5 mr-1.5 text-indigo-300" aria-hidden="true" />
                <span className="truncate">{stylist.name}</span>
              </div>
            ))}

            {/* Time slots */}
            {slots.map((slot) => (
              <React.Fragment key={slot}>
                <div
                  className="border-t border-slate-800/90 text-xs text-slate-400 pr-3 flex items-start justify-end pt-2 bg-[#090d16] font-medium tabular-nums sticky left-0 z-20"
                  style={{ gridColumn: 1 }}
                >
                  {minutesToTimeLabel(slot)}
                </div>
                {safeStylists.map((stylist, index) => {
                  const timeOffBlock = safeTimeOff.find(
                    (block) =>
                      block.stylist_id === stylist.id &&
                      parseTimeToMinutes(block.start_time) <= slot &&
                      parseTimeToMinutes(block.end_time) > slot
                  );
                  const bookingAtSlot = safeBookings.some((booking) => {
                    if (booking.stylist_id !== stylist.id) return false;
                    const start = parseTimeToMinutes(booking.start_time);
                    const end = parseTimeToMinutes(booking.end_time);
                    return start <= slot && end > slot;
                  });
                  const stylistStart = parseTimeToMinutes(
                    String(stylist.work_start ?? "09:00").slice(0, 5)
                  );
                  const stylistEnd = parseTimeToMinutes(
                    String(stylist.work_end ?? "17:00").slice(0, 5)
                  );
                  const isWithinHours = slot >= stylistStart && slot < stylistEnd;

                  if (timeOffBlock) {
                    return (
                      <div
                        key={`${stylist.id}-${slot}-timeoff`}
                        className="border-t border-l border-slate-800/90 bg-rose-500/10 text-rose-300 text-xs flex items-center justify-center"
                        style={{ gridColumn: index + 2 }}
                      >
                        Time off
                      </div>
                    );
                  }
                  if (bookingAtSlot) {
                    return null;
                  }
                  return (
                    <div
                      key={`${stylist.id}-${slot}`}
                      className={`border-t border-l border-slate-800/90 ${
                        isWithinHours
                          ? "bg-[#090d16] hover:bg-indigo-500/10 transition-colors"
                          : "bg-[#111726]/60"
                      }`}
                      style={{ gridColumn: index + 2 }}
                      onDragOver={
                        isWithinHours ? (e) => e.preventDefault() : undefined
                      }
                      onDragEnter={
                        isWithinHours
                          ? (e) => {
                              e.currentTarget.style.backgroundColor =
                                "rgba(99, 102, 241, 0.2)";
                            }
                          : undefined
                      }
                      onDragLeave={
                        isWithinHours
                          ? (e) => {
                              e.currentTarget.style.backgroundColor = "";
                            }
                          : undefined
                      }
                      onDrop={
                        isWithinHours
                          ? (e) => {
                              e.preventDefault();
                              e.currentTarget.style.backgroundColor = "";
                              const bookingId = e.dataTransfer.getData("text/plain");
                              if (bookingId) {
                                const booking = safeBookings.find(
                                  (b) => b.id === bookingId
                                );
                                if (!booking) return;
                                const duration =
                                  parseTimeToMinutes(booking.end_time) -
                                  parseTimeToMinutes(booking.start_time);
                                if (
                                  slot < stylistStart ||
                                  slot + duration > stylistEnd
                                ) {
                                  alert(
                                    "Cannot drop: the booking would extend outside the stylist's working hours."
                                  );
                                  return;
                                }
                                onReschedule(bookingId, stylist.id, slot);
                              }
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </React.Fragment>
            ))}

            {/* Booking blocks */}
            {safeBookings.map((booking) => {
              const startMinutes = parseTimeToMinutes(booking.start_time);
              const endMinutes = parseTimeToMinutes(booking.end_time);
              const rowStart =
                Math.floor((startMinutes - timeRange.start) / SLOT_MINUTES) + 2;
              const rowSpan = Math.max(
                1,
                Math.ceil((endMinutes - startMinutes) / SLOT_MINUTES)
              );
              const stylistIndex = safeStylists.findIndex(
                (s) => s.id === booking.stylist_id
              );
              if (stylistIndex === -1) return null;
              const stylist = safeStylists[stylistIndex];
              const normalizedFilter = styleFilter.trim().toLowerCase();
              const matchesStyle =
                !normalizedFilter ||
                (booking.preferred_style_text || "")
                  .toLowerCase()
                  .includes(normalizedFilter);

              return (
                <div
                  key={booking.id}
                  draggable={stylist.active}
                  onDragStart={(e: React.DragEvent<HTMLDivElement>) => {
                    const dragImage = document.createElement("div");
                    dragImage.style.width = "20px";
                    dragImage.style.height = "20px";
                    dragImage.style.background = "#6366f1";
                    dragImage.style.borderRadius = "4px";
                    document.body.appendChild(dragImage);
                    e.dataTransfer.setDragImage(dragImage, 10, 10);
                    e.dataTransfer.setData("text/plain", booking.id);
                    setTimeout(() => document.body.removeChild(dragImage), 0);
                  }}
                  onClick={() => onSelectBooking(booking)}
                  className={`m-1 rounded-xl bg-indigo-500/15 border border-indigo-400/40 hover:border-indigo-400/75 hover:bg-indigo-500/20 px-3 py-2 text-xs text-slate-50 z-20 cursor-pointer active:cursor-grabbing transition-colors ${
                    normalizedFilter && !matchesStyle ? "opacity-35" : ""
                  }`}
                  style={{
                    gridColumn: stylistIndex + 2,
                    gridRow: `${rowStart} / span ${rowSpan}`,
                    minWidth: 0,
                  }}
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-slate-50 truncate">
                        {booking.secondary_service_name
                          ? `${booking.service_name} + ${booking.secondary_service_name}`
                          : booking.service_name}
                      </div>
                      <div className="text-[11px] text-indigo-200 tabular-nums mt-0.5">
                        {formatSlotText(booking.start_time)}–{formatSlotText(booking.end_time)}
                      </div>
                      <div className="text-[11px] text-slate-300 truncate mt-0.5">
                        {booking.customer_name || "Guest"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCancel(booking.id);
                      }}
                      className="px-2 py-0.5 text-[11px] bg-rose-500/15 border border-rose-500/30 text-rose-300 rounded-md hover:bg-rose-500/25 transition-colors shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    </>
  );
}

export default ScheduleGrid;
