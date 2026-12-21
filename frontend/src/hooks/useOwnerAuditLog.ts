/**
 * Hook for loading shop-scoped operational Audit Log events on /s/[slug]/owner.
 */

import { useCallback, useState } from "react";
import { useGetAuthToken } from "@/lib/api.client";
import type { AuditLogEvent } from "@/lib/owner-types";
import { getApiBase } from "@/lib/owner-utils";

const API_BASE = getApiBase();

export function useOwnerAuditLog(shopSlug?: string) {
  const getAuthToken = useGetAuthToken();
  const [events, setEvents] = useState<AuditLogEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAuditLog = useCallback(
    async (limit = 50) => {
      if (!shopSlug) return;
      setLoading(true);
      setError(null);
      try {
        const token = await getAuthToken();
        if (!token) {
          setError("Authentication required to view audit logs.");
          return;
        }
        const res = await fetch(
          `${API_BASE}/s/${encodeURIComponent(shopSlug)}/owner/audit-log?limit=${limit}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
        if (!res.ok) {
          const err = await res.json().catch(() => ({ detail: "Failed to load audit log" }));
          setError(err.detail || "Failed to load audit log");
          return;
        }
        const data = (await res.json()) as { events?: AuditLogEvent[] };
        setEvents(Array.isArray(data.events) ? data.events : []);
      } catch (err) {
        console.error("Failed to load audit log:", err);
        setError("Network error while loading audit log.");
      } finally {
        setLoading(false);
      }
    },
    [shopSlug, getAuthToken]
  );

  return {
    events,
    loading,
    error,
    fetchAuditLog,
  };
}
