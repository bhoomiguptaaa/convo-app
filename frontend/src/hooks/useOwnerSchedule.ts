/**
 * Hook for managing schedule/calendar data
 * Extracted from legacy /owner/page.tsx
 */

import { useState, useCallback, useMemo, useEffect } from "react";
import type { OwnerSchedule, ScheduleBooking } from "@/lib/owner-types";
import { SLOT_MINUTES } from "@/lib/owner-types";
import { getApiBase, parseTimeToMinutes, minutesToTimeValue } from "@/lib/owner-utils";
import {
  addDaysToDateString,
  getDateInTimeZone,
  getTimeZoneOffsetMinutes,
  normalizeTimeZone,
} from "@/lib/timezone";
import { useGetAuthToken } from "@/lib/api.client";

const API_BASE = getApiBase();

export function useOwnerSchedule(shopSlug?: string, shopTimezone?: string) {
  const activeTimeZone = normalizeTimeZone(shopTimezone);
  const getAuthToken = useGetAuthToken();
  const [schedule, setSchedule] = useState<OwnerSchedule | null>(null);
  const [date, setDate] = useState(() => getDateInTimeZone(activeTimeZone));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDate(getDateInTimeZone(activeTimeZone));
  }, [activeTimeZone]);
  
  // Selection state
  const [selectedBooking, setSelectedBooking] = useState<ScheduleBooking | null>(null);
  const [styleFilter, setStyleFilter] = useState("");

  const getEndpoint = useCallback((path: string) => {
    if (shopSlug) {
      return `${API_BASE}/s/${shopSlug}${path}`;
    }
    return `${API_BASE}${path}`;
  }, [shopSlug]);

  const fetchSchedule = useCallback(async (targetDate = date) => {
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
      const tzOffset = getTimeZoneOffsetMinutes(activeTimeZone, targetDate);
      const res = await fetch(
        getEndpoint(`/owner/schedule?date=${targetDate}&tz_offset_minutes=${tzOffset}`),
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
      if (res.ok) {
        const raw = (await res.json()) as Partial<OwnerSchedule>;
        const normalizedStylists = Array.isArray(raw.stylists)
          ? raw.stylists.map((s) => ({
              ...s,
              work_start: String(s.work_start ?? "09:00").slice(0, 5),
              work_end: String(s.work_end ?? "17:00").slice(0, 5),
              specialties: Array.isArray(s.specialties) ? s.specialties : [],
              time_off_count: Number(s.time_off_count ?? 0),
              active: Boolean(s.active ?? true),
            }))
          : [];
        const data: OwnerSchedule = {
          date: String(raw.date ?? targetDate),
          stylists: normalizedStylists,
          bookings: Array.isArray(raw.bookings) ? raw.bookings : [],
          time_off: Array.isArray(raw.time_off) ? raw.time_off : [],
        };
        setSchedule(data);
      } else {
        setError("Failed to fetch schedule");
        console.error("Schedule fetch failed:", res.status, res.statusText);
      }
    } catch (err) {
      console.error("Failed to fetch schedule:", err);
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [date, getEndpoint, shopSlug, getAuthToken, activeTimeZone]);

  const changeDate = useCallback((newDate: string) => {
    setDate(newDate);
  }, []);

  const goToPrevDay = useCallback(() => {
    const newDate = addDaysToDateString(date, -1);
    setDate(newDate);
    return newDate;
  }, [date]);

  const goToNextDay = useCallback(() => {
    const newDate = addDaysToDateString(date, 1);
    setDate(newDate);
    return newDate;
  }, [date]);

  const rescheduleBooking = useCallback(async (
    bookingId: string,
    stylistId: number,
    startMinutes: number
  ) => {
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Not authenticated");
      const tzOffset = getTimeZoneOffsetMinutes(activeTimeZone, date);
      const res = await fetch(getEndpoint("/owner/bookings/reschedule"), {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          booking_id: bookingId,
          stylist_id: stylistId,
          date: date,
          start_time: minutesToTimeValue(startMinutes),
          tz_offset_minutes: tzOffset,
        }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.detail || "Failed to reschedule");
      }
      await fetchSchedule(date);
    } catch (err) {
      console.error("Failed to reschedule booking:", err);
      throw err;
    }
  }, [date, getEndpoint, fetchSchedule, getAuthToken, activeTimeZone]);

  const cancelBooking = useCallback(async (bookingId: string) => {
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Not authenticated");
      await fetch(getEndpoint("/owner/bookings/cancel"), {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ booking_id: bookingId }),
      });
      await fetchSchedule(date);
    } catch (err) {
      console.error("Failed to cancel booking:", err);
      throw err;
    }
  }, [date, getEndpoint, fetchSchedule, getAuthToken]);

  // Derived state
  const stylists = useMemo(() => {
    const list = Array.isArray(schedule?.stylists) ? schedule.stylists : [];
    return [...list].sort((a, b) => a.id - b.id);
  }, [schedule?.stylists]);

  const bookings = Array.isArray(schedule?.bookings) ? schedule.bookings : [];
  const timeOff = Array.isArray(schedule?.time_off) ? schedule.time_off : [];

  const minWidth = useMemo(
    () => 140 + (stylists.length || 1) * 180,
    [stylists]
  );

  const timeRange = useMemo(() => {
    if (stylists.length === 0) {
      return { start: 9 * 60, end: 19 * 60 + SLOT_MINUTES };
    }
    const start = Math.min(
      ...stylists.map((stylist) => parseTimeToMinutes(stylist.work_start))
    );
    const end = Math.max(
      ...stylists.map((stylist) => parseTimeToMinutes(stylist.work_end))
    );
    return { start, end: end + SLOT_MINUTES };
  }, [stylists]);

  const slots = useMemo(() => {
    const items: number[] = [];
    for (let m = timeRange.start; m < timeRange.end; m += SLOT_MINUTES) {
      items.push(m);
    }
    return items;
  }, [timeRange]);

  return {
    // State
    schedule,
    date,
    loading,
    error,
    selectedBooking,
    styleFilter,
    
    // Derived
    stylists,
    bookings,
    timeOff,
    minWidth,
    timeRange,
    slots,
    
    // Actions
    fetchSchedule,
    changeDate,
    goToPrevDay,
    goToNextDay,
    rescheduleBooking,
    cancelBooking,
    setSelectedBooking,
    setStyleFilter,
    setSchedule,
  };
}
