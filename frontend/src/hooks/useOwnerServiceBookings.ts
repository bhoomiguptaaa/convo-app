/**
 * Hook for managing service booking counts
 * Multi-tenant version with shop slug support
 */

import { useState, useCallback } from "react";
import { getApiBase } from "@/lib/owner-utils";
import { useGetAuthToken } from "@/lib/api.client";

const API_BASE = getApiBase();

export type ServiceBooking = {
  id: string;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  stylist_name: string;
  status: string;
  start_time: string;
  end_time: string;
};

export function useOwnerServiceBookings(shopSlug?: string) {
  const getAuthToken = useGetAuthToken();
  const [bookingCounts, setBookingCounts] = useState<Record<number, number>>({});
  const [selectedBookings, setSelectedBookings] = useState<ServiceBooking[]>([]);
  const [selectedServiceName, setSelectedServiceName] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [countsLoading, setCountsLoading] = useState(false);

  const getEndpoint = useCallback((path: string) => {
    if (shopSlug) {
      return `${API_BASE}/s/${shopSlug}${path}`;
    }
    return `${API_BASE}${path}`;
  }, [shopSlug]);

  const fetchBookingCounts = useCallback(async () => {
    if (!shopSlug) return {};
    
    setCountsLoading(true);
    try {
      const token = await getAuthToken();
      if (!token) {
        setCountsLoading(false);
        return {};
      }

      const res = await fetch(getEndpoint("/services/booking-counts"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const raw: unknown = await res.json();
        const items = Array.isArray(raw) ? raw : [];
        const counts: Record<number, number> = {};
        items.forEach((entry) => {
          const item = entry as {
            id?: number;
            service_id?: number;
            booking_count?: number;
            upcoming_bookings?: number;
          };
          const serviceId = item.service_id ?? item.id;
          const bookingCount = item.upcoming_bookings ?? item.booking_count ?? 0;
          if (typeof serviceId === "number") {
            counts[serviceId] = Number(bookingCount);
          }
        });
        setBookingCounts(counts);
        return counts;
      }
    } catch (err) {
      console.error("Failed to fetch booking counts:", err);
    } finally {
      setCountsLoading(false);
    }
    return {};
  }, [getEndpoint, shopSlug, getAuthToken]);

  const fetchServiceBookings = useCallback(async (serviceId: number, serviceName: string) => {
    setLoading(true);
    setSelectedServiceName(serviceName);
    setModalOpen(true);
    try {
      const token = await getAuthToken();
      if (!token) {
        setSelectedBookings([]);
        setLoading(false);
        return [];
      }

      const res = await fetch(getEndpoint(`/services/${serviceId}/bookings`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const raw: unknown = await res.json();
        const data: ServiceBooking[] = Array.isArray(raw)
          ? raw
          : raw && typeof raw === "object" && "bookings" in raw && Array.isArray((raw as { bookings?: ServiceBooking[] }).bookings)
            ? (raw as { bookings: ServiceBooking[] }).bookings
            : [];
        setSelectedBookings(data);
        return data;
      } else {
        setSelectedBookings([]);
        return [];
      }
    } catch (err) {
      console.error("Failed to fetch service bookings:", err);
      setSelectedBookings([]);
      return [];
    } finally {
      setLoading(false);
    }
  }, [getEndpoint, getAuthToken]);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setSelectedBookings([]);
  }, []);

  return {
    // State
    bookingCounts,
    selectedBookings,
    selectedServiceName,
    modalOpen,
    loading,
    countsLoading,

    // Actions
    fetchBookingCounts,
    fetchServiceBookings,
    closeModal,
  };
}
