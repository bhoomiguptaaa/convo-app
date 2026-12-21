/**
 * Hook for stylist time off entries (individual stylist view)
 * Multi-tenant version with shop slug support
 */

import { useState, useCallback } from "react";
import { getApiBase } from "@/lib/owner-utils";
import { getTimeZoneOffsetMinutes, normalizeTimeZone } from "@/lib/timezone";
import { useGetAuthToken } from "@/lib/api.client";

const API_BASE = getApiBase();

export type OwnerTimeOffEntry = {
  start_time: string;
  end_time: string;
  date: string;
  reason?: string | null;
};

export function useOwnerStylistTimeOff(shopSlug?: string, shopTimezone?: string) {
  const activeTimeZone = normalizeTimeZone(shopTimezone);
  const getAuthToken = useGetAuthToken();
  const [timeOffEntries, setTimeOffEntries] = useState<Record<number, OwnerTimeOffEntry[]>>({});
  const [openStylistId, setOpenStylistId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const getEndpoint = useCallback((path: string) => {
    if (shopSlug) {
      return `${API_BASE}/s/${shopSlug}${path}`;
    }
    return `${API_BASE}${path}`;
  }, [shopSlug]);

  const fetchTimeOffForStylist = useCallback(async (stylistId: number) => {
    if (!shopSlug) return [];
    
    // Skip if already loaded
    if (timeOffEntries[stylistId]) return timeOffEntries[stylistId];
    
    setLoading(true);
    try {
      const token = await getAuthToken();
      if (!token) {
        setLoading(false);
        return [];
      }

      const tzOffset = getTimeZoneOffsetMinutes(activeTimeZone);
      const res = await fetch(
        getEndpoint(`/owner/stylists/${stylistId}/time_off?tz_offset_minutes=${tzOffset}`),
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.ok) {
        const raw: unknown = await res.json();
        const data: OwnerTimeOffEntry[] = Array.isArray(raw) ? raw : [];
        setTimeOffEntries((prev) => ({ ...prev, [stylistId]: data }));
        return data;
      }
    } catch (err) {
      console.error("Failed to fetch time off:", err);
    } finally {
      setLoading(false);
    }
    return [];
  }, [timeOffEntries, getEndpoint, shopSlug, getAuthToken, activeTimeZone]);

  const toggleStylistTimeOff = useCallback((stylistId: number) => {
    const next = openStylistId === stylistId ? null : stylistId;
    setOpenStylistId(next);
    if (next) {
      fetchTimeOffForStylist(stylistId);
    }
  }, [openStylistId, fetchTimeOffForStylist]);

  const refreshStylistTimeOff = useCallback(async (stylistId: number) => {
    // Force refresh by clearing cache first
    setTimeOffEntries((prev) => {
      const rest = { ...prev };
      delete rest[stylistId];
      return rest;
    });
    return fetchTimeOffForStylist(stylistId);
  }, [fetchTimeOffForStylist]);

  return {
    // State
    timeOffEntries,
    openStylistId,
    loading,

    // Actions
    fetchTimeOffForStylist,
    toggleStylistTimeOff,
    refreshStylistTimeOff,
    setOpenStylistId,
  };
}
