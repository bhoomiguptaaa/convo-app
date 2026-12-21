"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { SignOutButton, useAuth } from "@clerk/nextjs";
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  Calendar,
  Car,
  Check,
  ChevronRight,
  Clock,
  Edit2,
  Loader2,
  LogOut,
  MapPin,
  Phone,
  Plane,
  Plus,
  RefreshCw,
  ServerOff,
  Settings,
  ShieldOff,
  User,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { CabSummaryBar } from "@/components/owner/CabSummaryBar";
import { PricingSettings } from "@/components/owner/PricingSettings";
import {
  Badge,
  Button,
  Card,
  Input,
  PortalHeader,
  SegmentedControl,
  Textarea,
  type SegmentedOption,
} from "@/components/ui";
import {
  apiFetch,
  getShopBySlug,
  getShopInfo,
  isApiError,
  type Shop,
} from "@/lib/api";
import { DEFAULT_SHOP_TIMEZONE, normalizeTimeZone } from "@/lib/timezone";

type ErrorType =
  | "auth"
  | "permission"
  | "not_found"
  | "network"
  | "server"
  | "validation"
  | null;

interface CabOwner {
  id: string;
  shop_id: number;
  business_name: string;
  contact_email?: string;
  contact_phone?: string;
  whatsapp_phone?: string;
  is_active: boolean;
}

interface CabDriver {
  id: string;
  cab_owner_id: string;
  name: string;
  phone: string;
  whatsapp_phone?: string;
  status: "ACTIVE" | "INACTIVE";
}

interface CabBooking {
  id: string;
  pickup_text: string;
  drop_text: string;
  pickup_time: string;
  vehicle_type: string;
  flight_number?: string;
  passengers?: number;
  luggage?: number;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  distance_miles?: number;
  duration_minutes?: number;
  raw_price?: number;
  final_price?: number;
  original_price?: number;
  price_override?: number;
  status: "PENDING" | "CONFIRMED" | "COMPLETED" | "REJECTED" | "CANCELLED";
  created_at: string;
  confirmed_at?: string;
  rejected_at?: string;
  rejection_reason?: string;
  assigned_driver_id?: number;
  assigned_driver?: CabDriver;
  assigned_at?: string;
}

type RawCabBooking = Omit<CabBooking, "id"> & {
  id?: string;
  booking_id?: string;
};

interface CabBookingListResponse {
  items: RawCabBooking[];
  total: number;
  page: number;
  page_size: number;
}

interface AssignDriverResponse {
  booking_id?: string;
  pickup_text?: string;
  drop_text?: string;
  pickup_time?: string;
  vehicle_type?: string;
  status?: CabBooking["status"];
  created_at?: string;
  assigned_driver_id?: number;
  assigned_driver?: CabDriver;
  assigned_at?: string;
}

type TabType = "requests" | "rides" | "drivers";

function formatDate(
  dateStr: string,
  timeZone: string = DEFAULT_SHOP_TIMEZONE
): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-US", {
    timeZone: normalizeTimeZone(timeZone),
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatVehicleType(type: string): string {
  switch (type) {
    case "SEDAN_4":
      return "Sedan (4 pax)";
    case "SUV":
      return "SUV (6 pax)";
    case "VAN":
      return "Van (8+ pax)";
    default:
      return type;
  }
}

function getErrorMessage(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (detail === null || detail === undefined) return "An error occurred";
  if (Array.isArray(detail)) {
    return detail
      .map((e) =>
        typeof e === "object"
          ? ((e as Record<string, unknown>).msg as string) ||
            JSON.stringify(e)
          : String(e)
      )
      .join(", ");
  }
  if (typeof detail === "object") {
    const obj = detail as Record<string, unknown>;
    return (
      (obj.message as string) ||
      (obj.msg as string) ||
      (obj.error as string) ||
      JSON.stringify(detail)
    );
  }
  return String(detail);
}

function classifyError(err: unknown): { type: ErrorType; message: string } {
  if (isApiError(err)) {
    const message = getErrorMessage(err.detail);
    switch (err.status) {
      case 401:
        return { type: "auth", message: "Please log in to access this page." };
      case 403:
        return {
          type: "permission",
          message:
            message || "You don't have permission to access this shop.",
        };
      case 404:
        return { type: "not_found", message: message || "Resource not found." };
      case 422:
        return { type: "server", message: `Validation error: ${message}` };
      case 503:
        return { type: "network", message: "Backend server is unavailable." };
      default:
        if (err.status >= 500) {
          return {
            type: "server",
            message: message || "Server error occurred.",
          };
        }
        return { type: "server", message: message || "Request failed." };
    }
  }
  if (err instanceof Error) {
    return { type: "network", message: err.message };
  }
  return {
    type: "network",
    message: "Network error. Please check your connection.",
  };
}

export default function CabManagementPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;

  const { isLoaded: authLoaded, isSignedIn, userId: clerkUserId } = useAuth();
  const userId = authLoaded && isSignedIn ? clerkUserId ?? null : null;

  const [shop, setShop] = useState<Shop | null>(null);
  const [shopLoading, setShopLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorType] = useState<ErrorType>(null);

  const [activeTab, setActiveTab] = useState<TabType>("rides");
  const [requests, setRequests] = useState<CabBooking[]>([]);
  const [rides, setRides] = useState<CabBooking[]>([]);
  const [drivers, setDrivers] = useState<CabDriver[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorType, setErrorType] = useState<ErrorType>(null);

  const [selectedBooking, setSelectedBooking] = useState<CabBooking | null>(
    null
  );
  const [actionLoading, setActionLoading] = useState(false);
  const [priceOverrideValue, setPriceOverrideValue] = useState("");
  const [showPriceOverride, setShowPriceOverride] = useState(false);
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectModal, setShowRejectModal] = useState(false);

  const [showAddDriverModal, setShowAddDriverModal] = useState(false);
  const [newDriverName, setNewDriverName] = useState("");
  const [newDriverPhone, setNewDriverPhone] = useState("");
  const [newDriverWhatsapp, setNewDriverWhatsapp] = useState("");
  const [driverLoading, setDriverLoading] = useState(false);

  const [selectedDriver, setSelectedDriver] = useState<CabDriver | null>(null);
  const [driverBookings, setDriverBookings] = useState<CabBooking[]>([]);
  const [driverBookingsLoading, setDriverBookingsLoading] = useState(false);
  const [selectedDriverId, setSelectedDriverId] = useState<string>("");

  useEffect(() => {
    async function loadShop() {
      setShopLoading(true);
      setAuthError(null);

      try {
        const shopInfo = await getShopInfo(slug);
        if (!shopInfo.is_cab_service) {
          router.replace(`/s/${slug}/owner`);
          return;
        }
        const shopData = await getShopBySlug(slug);
        setShop(shopData);
        setShopLoading(false);
      } catch (err) {
        console.error("Failed to load shop:", err);
        setAuthError("Shop not found");
        setShopLoading(false);
      }
    }

    if (slug) {
      loadShop();
    }
  }, [slug, router]);

  useEffect(() => {
    async function checkCabOwner() {
      if (!userId || !shop) return;

      try {
        await apiFetch<CabOwner>(`/s/${slug}/owner/cab/owner`);
      } catch (err) {
        if (isApiError(err) && err.status === 404) {
          router.push(`/s/${slug}/owner/cab/setup`);
          return;
        }
        console.error("Error checking cab owner:", err);
      }
    }

    if (userId && shop) {
      checkCabOwner();
    }
  }, [slug, userId, shop, router]);

  const fetchRequests = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    setErrorType(null);

    try {
      const data: CabBookingListResponse = await apiFetch(
        `/s/${slug}/owner/cab/requests`
      );
      const mappedItems: CabBooking[] = data.items.map((item: RawCabBooking) => ({
        ...item,
        id: item.booking_id || item.id || "",
      }));
      setRequests(mappedItems);
    } catch (err) {
      console.error("Error fetching requests:", err);
      const { type, message } = classifyError(err);
      setError(message);
      setErrorType(type);
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [slug, userId]);

  const fetchRides = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    setErrorType(null);

    try {
      const data: CabBookingListResponse = await apiFetch(
        `/s/${slug}/owner/cab/rides?upcoming_only=true`
      );
      const mappedItems: CabBooking[] = data.items.map((item: RawCabBooking) => ({
        ...item,
        id: item.booking_id || item.id || "",
      }));
      setRides(mappedItems);
    } catch (err) {
      console.error("Error fetching rides:", err);
      const { type, message } = classifyError(err);
      setError(message);
      setErrorType(type);
      setRides([]);
    } finally {
      setLoading(false);
    }
  }, [slug, userId]);

  const fetchDrivers = useCallback(async () => {
    if (!userId) return;
    setDriverLoading(true);

    try {
      const data = await apiFetch<{ items: CabDriver[] }>(
        `/s/${slug}/owner/cab/drivers`
      );
      setDrivers(data.items || []);
    } catch (err) {
      console.error("Error fetching drivers:", err);
    } finally {
      setDriverLoading(false);
    }
  }, [slug, userId]);

  const fetchDriverBookings = useCallback(
    async (driverId: string) => {
      if (!userId) return;
      setDriverBookingsLoading(true);

      try {
        const data = await apiFetch<{ items: RawCabBooking[] }>(
          `/s/${slug}/owner/cab/drivers/${driverId}/bookings?upcoming_only=false`
        );
        const items: CabBooking[] = (data.items || []).map(
          (item: RawCabBooking) => ({
            ...item,
            id: item.id || item.booking_id || "",
          })
        );
        setDriverBookings(items);
      } catch (err) {
        console.error("Error fetching driver bookings:", err);
        setDriverBookings([]);
      } finally {
        setDriverBookingsLoading(false);
      }
    },
    [slug, userId]
  );

  const handleDriverClick = (driver: CabDriver) => {
    setSelectedDriver(driver);
    fetchDriverBookings(driver.id);
  };

  useEffect(() => {
    if (userId) {
      fetchDrivers();
    }
  }, [userId, fetchDrivers]);

  useEffect(() => {
    if (userId && activeTab === "requests") {
      fetchRequests();
    } else if (userId && activeTab === "rides") {
      fetchRides();
    } else if (userId && activeTab === "drivers") {
      fetchDrivers();
    }
  }, [userId, activeTab, fetchRequests, fetchRides, fetchDrivers]);

  useEffect(() => {
    if (
      !showRejectModal &&
      !selectedBooking &&
      !showAddDriverModal &&
      !showPricingModal &&
      !selectedDriver
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showRejectModal) {
        setShowRejectModal(false);
        setRejectReason("");
      } else if (selectedBooking) {
        setSelectedBooking(null);
      } else if (showAddDriverModal) {
        setShowAddDriverModal(false);
      } else if (showPricingModal) {
        setShowPricingModal(false);
      } else if (selectedDriver) {
        setSelectedDriver(null);
        setDriverBookings([]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    showRejectModal,
    selectedBooking,
    showAddDriverModal,
    showPricingModal,
    selectedDriver,
  ]);

  const handleConfirm = async (bookingId: string | undefined) => {
    if (!userId || !bookingId) {
      setError("Invalid booking ID");
      setErrorType("validation");
      return;
    }
    setActionLoading(true);
    try {
      await apiFetch(`/s/${slug}/owner/cab/requests/${bookingId}/confirm`, {
        method: "POST",
      });
      setSelectedBooking(null);
      await fetchRequests();
      await fetchRides();
    } catch (err) {
      const { type, message } = classifyError(err);
      setError(message);
      setErrorType(type);
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async (bookingId: string | undefined) => {
    if (!userId || !bookingId) {
      setError("Invalid booking ID");
      setErrorType("validation");
      return;
    }
    setActionLoading(true);
    try {
      await apiFetch(
        `/s/${slug}/owner/cab/requests/${bookingId}/reject?reason=${encodeURIComponent(rejectReason)}`,
        { method: "POST" }
      );
      setSelectedBooking(null);
      setShowRejectModal(false);
      setRejectReason("");
      await fetchRequests();
    } catch (err) {
      const { type, message } = classifyError(err);
      setError(message);
      setErrorType(type);
    } finally {
      setActionLoading(false);
    }
  };

  const handlePriceOverride = async (bookingId: string) => {
    if (!userId || !priceOverrideValue) return;
    setActionLoading(true);
    try {
      const updatedBooking = await apiFetch<CabBooking>(
        `/s/${slug}/owner/cab/requests/${bookingId}/override-price`,
        {
          method: "POST",
          body: { price: parseFloat(priceOverrideValue) },
        }
      );
      setSelectedBooking(updatedBooking);
      setShowPriceOverride(false);
      setPriceOverrideValue("");
      await fetchRequests();
    } catch (err) {
      const { type, message } = classifyError(err);
      setError(message);
      setErrorType(type);
    } finally {
      setActionLoading(false);
    }
  };

  const handleAddDriver = async () => {
    if (!userId || !newDriverName || !newDriverPhone) return;
    setDriverLoading(true);
    try {
      await apiFetch(`/s/${slug}/owner/cab/drivers`, {
        method: "POST",
        body: {
          name: newDriverName,
          phone: newDriverPhone,
          whatsapp_phone: newDriverWhatsapp || undefined,
        },
      });
      setShowAddDriverModal(false);
      setNewDriverName("");
      setNewDriverPhone("");
      setNewDriverWhatsapp("");
      await fetchDrivers();
    } catch (err) {
      const { type, message } = classifyError(err);
      setError(message);
      setErrorType(type);
    } finally {
      setDriverLoading(false);
    }
  };

  const handleToggleDriverStatus = async (
    driverId: string,
    currentStatus: string
  ) => {
    if (!userId) return;
    setDriverLoading(true);
    const newStatus = currentStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      await apiFetch(`/s/${slug}/owner/cab/drivers/${driverId}`, {
        method: "PATCH",
        body: { status: newStatus },
      });
      await fetchDrivers();
    } catch (err) {
      const { type, message } = classifyError(err);
      setError(message);
      setErrorType(type);
    } finally {
      setDriverLoading(false);
    }
  };

  const handleAssignDriver = async (bookingId: string, driverId: string) => {
    if (!userId || !bookingId || !driverId) {
      setError("Invalid booking or driver ID");
      setErrorType("validation");
      return;
    }
    setActionLoading(true);
    try {
      const response = await apiFetch<AssignDriverResponse>(
        `/s/${slug}/owner/cab/requests/${bookingId}/assign-driver`,
        {
          method: "POST",
          body: { driver_id: driverId },
        }
      );
      const updatedBooking: CabBooking = {
        id: response.booking_id || bookingId,
        pickup_text:
          response.pickup_text || selectedBooking?.pickup_text || "",
        drop_text: response.drop_text || selectedBooking?.drop_text || "",
        pickup_time:
          response.pickup_time || selectedBooking?.pickup_time || "",
        vehicle_type:
          response.vehicle_type || selectedBooking?.vehicle_type || "SEDAN_4",
        status: response.status || "CONFIRMED",
        created_at:
          response.created_at ||
          selectedBooking?.created_at ||
          new Date().toISOString(),
        assigned_driver_id: response.assigned_driver_id,
        assigned_driver: response.assigned_driver,
        assigned_at: response.assigned_at,
        distance_miles: selectedBooking?.distance_miles,
        duration_minutes: selectedBooking?.duration_minutes,
        final_price: selectedBooking?.final_price,
        customer_name: selectedBooking?.customer_name,
        customer_phone: selectedBooking?.customer_phone,
        customer_email: selectedBooking?.customer_email,
      };
      setSelectedBooking(updatedBooking);
      setSelectedDriverId("");
      await fetchRides();
    } catch (err) {
      const { type, message } = classifyError(err);
      setError(message);
      setErrorType(type);
    } finally {
      setActionLoading(false);
    }
  };

  if (shopLoading) {
    return (
      <main
        role="status"
        className="min-h-screen bg-[#090d16] flex items-center justify-center"
      >
        <div className="text-center">
          <Loader2
            className="w-8 h-8 text-indigo-400 animate-spin mx-auto mb-3"
            aria-hidden="true"
          />
          <p className="text-sm text-slate-300">Loading cab workspace...</p>
        </div>
      </main>
    );
  }

  if (authError) {
    const AuthIcon =
      authErrorType === "permission"
        ? ShieldOff
        : authErrorType === "network"
          ? WifiOff
          : authErrorType === "server"
            ? ServerOff
            : AlertCircle;

    return (
      <main className="min-h-screen bg-[#090d16] flex items-center justify-center p-4">
        <Card role="alert" className="p-8 max-w-sm w-full text-center space-y-4">
          <AuthIcon
            className="w-10 h-10 text-rose-300 mx-auto"
            aria-hidden="true"
          />
          <p className="text-sm text-rose-300">{authError}</p>
          <Button
            type="button"
            variant="primary"
            onClick={() => router.push("/owner-landing")}
          >
            Back to Shops
          </Button>
        </Card>
      </main>
    );
  }

  const currentList = activeTab === "requests" ? requests : rides;
  const tabOptions: readonly SegmentedOption<TabType>[] = [
    {
      value: "requests",
      label: `Requests${requests.length > 0 ? ` (${requests.length})` : ""}`,
      icon: <Clock className="w-3.5 h-3.5" aria-hidden="true" />,
    },
    {
      value: "rides",
      label: `Confirmed${rides.length > 0 ? ` (${rides.length})` : ""}`,
      icon: <Calendar className="w-3.5 h-3.5" aria-hidden="true" />,
    },
    {
      value: "drivers",
      label: `Drivers${drivers.length > 0 ? ` (${drivers.length})` : ""}`,
      icon: <User className="w-3.5 h-3.5" aria-hidden="true" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
      <PortalHeader
        subtitle={`${shop?.name || "Cab Services"} · Manage bookings`}
        badge="Cab Operations"
        maxWidthClassName="max-w-5xl"
        rightSlot={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => router.push("/owner-landing")}
              aria-label="Back to Owner Landing"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Shops</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowPricingModal(true)}
              aria-label="Pricing Settings"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                activeTab === "requests" ? fetchRequests() : fetchRides()
              }
              disabled={loading}
              aria-label={
                activeTab === "requests"
                  ? "Refresh pending requests"
                  : "Refresh confirmed rides"
              }
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </Button>
            <SignOutButton redirectUrl="/owner-landing">
              <Button
                type="button"
                variant="danger"
                size="sm"
                aria-label="Sign Out"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </Button>
            </SignOutButton>
          </div>
        }
      />

      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 flex-1">
        <CabSummaryBar slug={slug} />

        <div className="mb-6">
          <SegmentedControl
            options={tabOptions}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Cab dashboard sections"
          />
        </div>

        {error && (
          <div
            role="alert"
            className={`mb-6 p-4 rounded-xl text-sm flex items-center gap-3 border ${
              errorType === "auth" || errorType === "permission"
                ? "bg-amber-500/15 border-amber-500/30 text-amber-200"
                : "bg-rose-500/15 border-rose-500/30 text-rose-200"
            }`}
          >
            {errorType === "network" ? (
              <WifiOff className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : errorType === "permission" ? (
              <ShieldOff className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : errorType === "server" ? (
              <ServerOff className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            )}
            <span className="flex-1">{error}</span>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setErrorType(null);
              }}
              aria-label="Dismiss error"
              className="p-1 hover:bg-white/10 rounded cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {loading && (
          <div className="text-center py-12">
            <Loader2
              className="w-7 h-7 text-indigo-400 animate-spin mx-auto mb-3"
              aria-hidden="true"
            />
            <p className="text-sm text-slate-300">Loading rides...</p>
          </div>
        )}

        {!loading && activeTab !== "drivers" && currentList.length === 0 && (
          <Card className="p-12 text-center">
            <Car
              className="w-10 h-10 text-slate-400 mx-auto mb-3"
              aria-hidden="true"
            />
            <h3 className="text-base font-semibold text-slate-50 mb-1">
              {activeTab === "requests"
                ? "No pending requests"
                : "No upcoming rides"}
            </h3>
            <p className="text-sm text-slate-400">
              {activeTab === "requests"
                ? "New booking requests will appear here"
                : "Confirmed rides will appear here"}
            </p>
          </Card>
        )}

        {activeTab === "drivers" && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => setShowAddDriverModal(true)}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add Driver
              </Button>
            </div>

            {driverLoading ? (
              <div className="text-center py-12">
                <Loader2
                  className="w-7 h-7 text-indigo-400 animate-spin mx-auto mb-3"
                  aria-hidden="true"
                />
                <p className="text-sm text-slate-300">Loading drivers...</p>
              </div>
            ) : drivers.length === 0 ? (
              <Card className="p-12 text-center space-y-3">
                <User
                  className="w-10 h-10 text-slate-400 mx-auto"
                  aria-hidden="true"
                />
                <h3 className="text-base font-semibold text-slate-50">
                  No drivers yet
                </h3>
                <p className="text-sm text-slate-400">
                  Add drivers to assign them to cab bookings
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => setShowAddDriverModal(true)}
                >
                  Add Your First Driver
                </Button>
              </Card>
            ) : (
              drivers.map((driver) => (
                <Card key={driver.id} interactive className="p-5">
                  <div className="flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => handleDriverClick(driver)}
                      aria-label={`View schedule for driver ${driver.name}`}
                      className="flex items-center gap-4 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
                        <User className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-slate-50">
                          {driver.name}
                        </h3>
                        <div className="flex items-center gap-3 text-xs text-slate-300 mt-1">
                          <span className="flex items-center gap-1">
                            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                            {driver.phone}
                          </span>
                          {driver.whatsapp_phone && (
                            <Badge variant="success">WhatsApp</Badge>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-3">
                      <Badge
                        variant={
                          driver.status === "ACTIVE" ? "success" : "neutral"
                        }
                      >
                        {driver.status}
                      </Badge>
                      <Button
                        type="button"
                        variant={
                          driver.status === "ACTIVE" ? "danger" : "secondary"
                        }
                        size="sm"
                        onClick={() =>
                          handleToggleDriverStatus(driver.id, driver.status)
                        }
                        disabled={driverLoading}
                      >
                        {driver.status === "ACTIVE" ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        )}

        {!loading && activeTab !== "drivers" && currentList.length > 0 && (
          <div className="space-y-4">
            {currentList.map((booking, index) => (
              <button
                type="button"
                key={booking.id || `booking-${index}`}
                onClick={() => {
                  const bookingWithId: CabBooking = {
                    ...booking,
                    id:
                      booking.id ||
                      (booking as RawCabBooking).booking_id ||
                      "",
                  };
                  setSelectedBooking(bookingWithId);
                }}
                className="w-full text-left bg-[#111726] border border-slate-800/90 hover:border-slate-700 rounded-2xl p-5 transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2.5">
                      <div className="flex items-center gap-1.5 text-sm font-medium text-slate-50 truncate">
                        <MapPin
                          className="w-4 h-4 text-emerald-300 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{booking.pickup_text}</span>
                      </div>
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <div className="flex items-center gap-1.5 text-sm font-medium text-slate-50 truncate">
                        <MapPin
                          className="w-4 h-4 text-rose-300 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{booking.drop_text}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                        {formatDate(booking.pickup_time, shop?.timezone)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Car className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                        {formatVehicleType(booking.vehicle_type)}
                      </span>
                      {booking.distance_miles && (
                        <span>{booking.distance_miles} mi</span>
                      )}
                      {booking.flight_number && (
                        <span className="flex items-center gap-1">
                          <Plane className="w-3.5 h-3.5" aria-hidden="true" />
                          {booking.flight_number}
                        </span>
                      )}
                    </div>

                    {booking.customer_name && (
                      <p className="text-xs text-slate-400 mt-2">
                        {booking.customer_name}
                        {booking.customer_phone && ` · ${booking.customer_phone}`}
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0 space-y-1.5">
                    <p className="text-lg font-bold text-indigo-300 tabular-nums">
                      ${booking.final_price?.toFixed(2) || "—"}
                    </p>
                    {booking.price_override && (
                      <p className="text-xs text-amber-300">Price adjusted</p>
                    )}
                    <div className="flex flex-col items-end gap-1">
                      <Badge
                        variant={
                          booking.status === "PENDING"
                            ? "warning"
                            : booking.status === "CONFIRMED"
                              ? "success"
                              : booking.status === "COMPLETED"
                                ? "accent"
                                : "danger"
                        }
                      >
                        {booking.status}
                      </Badge>
                      {booking.status === "CONFIRMED" && (
                        <Badge
                          variant={
                            booking.assigned_driver ? "accent" : "warning"
                          }
                        >
                          {booking.assigned_driver
                            ? "Driver Assigned"
                            : "Unassigned"}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Booking Detail Modal */}
      {selectedBooking && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 overlay"
          onClick={() => setSelectedBooking(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cab-booking-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-lg w-full relative max-h-[90vh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setSelectedBooking(null)}
              aria-label="Close booking details dialog"
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="mb-5 pr-8">
              <div className="flex items-center gap-2 mb-1">
                <Car className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                <h2
                  id="cab-booking-modal-title"
                  className="text-lg font-bold text-slate-50"
                >
                  Booking Details
                </h2>
              </div>
              <p className="text-xs font-mono text-slate-400">
                ID: {selectedBooking.id?.slice(0, 8) || "N/A"}
              </p>
            </div>

            <div className="space-y-3 mb-5">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs text-slate-400">Pickup</p>
                  <p className="text-sm text-slate-50">
                    {selectedBooking.pickup_text}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 text-rose-300" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs text-slate-400">Drop-off</p>
                  <p className="text-sm text-slate-50">
                    {selectedBooking.drop_text}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-5">
              <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80">
                <p className="text-xs text-slate-400 mb-1">Pickup Time</p>
                <p className="text-sm font-medium text-slate-50">
                  {formatDate(selectedBooking.pickup_time, shop?.timezone)}
                </p>
              </div>
              <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80">
                <p className="text-xs text-slate-400 mb-1">Vehicle</p>
                <p className="text-sm font-medium text-slate-50">
                  {formatVehicleType(selectedBooking.vehicle_type)}
                </p>
              </div>
              {selectedBooking.distance_miles && (
                <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80">
                  <p className="text-xs text-slate-400 mb-1">Distance</p>
                  <p className="text-sm font-medium text-slate-50">
                    {selectedBooking.distance_miles} miles
                  </p>
                </div>
              )}
              {selectedBooking.duration_minutes && (
                <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80">
                  <p className="text-xs text-slate-400 mb-1">Est. Duration</p>
                  <p className="text-sm font-medium text-slate-50">
                    ~{selectedBooking.duration_minutes} min
                  </p>
                </div>
              )}
              {selectedBooking.flight_number && (
                <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80">
                  <p className="text-xs text-slate-400 mb-1">Flight</p>
                  <p className="text-sm font-medium text-slate-50 flex items-center gap-1">
                    <Plane className="w-3.5 h-3.5" aria-hidden="true" />
                    {selectedBooking.flight_number}
                  </p>
                </div>
              )}
              {selectedBooking.passengers && (
                <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80">
                  <p className="text-xs text-slate-400 mb-1">Passengers</p>
                  <p className="text-sm font-medium text-slate-50 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    {selectedBooking.passengers}
                  </p>
                </div>
              )}
              {selectedBooking.luggage && (
                <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80">
                  <p className="text-xs text-slate-400 mb-1">Luggage</p>
                  <p className="text-sm font-medium text-slate-50 flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
                    {selectedBooking.luggage} bags
                  </p>
                </div>
              )}
            </div>

            {(selectedBooking.customer_name ||
              selectedBooking.customer_email ||
              selectedBooking.customer_phone) && (
              <div className="mb-5">
                <h3 className="text-xs font-semibold text-slate-400 mb-2">
                  Customer
                </h3>
                <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80 space-y-1">
                  {selectedBooking.customer_name && (
                    <p className="text-sm text-slate-50">
                      {selectedBooking.customer_name}
                    </p>
                  )}
                  {selectedBooking.customer_email && (
                    <p className="text-xs text-slate-300">
                      {selectedBooking.customer_email}
                    </p>
                  )}
                  {selectedBooking.customer_phone && (
                    <p className="text-xs text-slate-300">
                      {selectedBooking.customer_phone}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="mb-5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-slate-400">
                  Pricing
                </h3>
                {selectedBooking.status === "PENDING" && !showPriceOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowPriceOverride(true);
                      setPriceOverrideValue(
                        selectedBooking.final_price?.toString() || ""
                      );
                    }}
                    className="text-xs text-indigo-300 hover:text-indigo-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Edit2 className="w-3 h-3" aria-hidden="true" />
                    Override
                  </button>
                )}
              </div>

              {showPriceOverride ? (
                <div className="rounded-xl p-3 bg-[#182034] border border-slate-700/80 flex items-center gap-2">
                  <div className="flex-1">
                    <Input
                      type="number"
                      value={priceOverrideValue}
                      onChange={(e) => setPriceOverrideValue(e.target.value)}
                      aria-label="Override price in dollars"
                      placeholder="Enter new price"
                      step="0.01"
                      min="0"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => handlePriceOverride(selectedBooking.id)}
                    disabled={actionLoading || !priceOverrideValue}
                  >
                    {actionLoading ? "..." : "Save"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setShowPriceOverride(false);
                      setPriceOverrideValue("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 flex items-center justify-between">
                  <div>
                    {selectedBooking.price_override &&
                      selectedBooking.original_price && (
                        <p className="text-xs text-slate-400 line-through mb-1">
                          ${selectedBooking.original_price.toFixed(2)}
                        </p>
                      )}
                    <p className="text-2xl font-bold text-indigo-300 tabular-nums">
                      ${selectedBooking.final_price?.toFixed(2) || "—"}
                    </p>
                  </div>
                  {selectedBooking.price_override && (
                    <Badge variant="warning">Adjusted</Badge>
                  )}
                </div>
              )}
            </div>

            {selectedBooking.status === "PENDING" && selectedBooking.id && (
              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  onClick={() => handleConfirm(selectedBooking.id)}
                  disabled={actionLoading}
                  className="flex-1 bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Confirm Booking
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="lg"
                  onClick={() => setShowRejectModal(true)}
                  disabled={actionLoading}
                  className="flex-1"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  Reject
                </Button>
              </div>
            )}

            {selectedBooking.status !== "PENDING" && (
              <div className="space-y-3">
                <div
                  className={`text-center py-3 rounded-xl border ${
                    selectedBooking.status === "CONFIRMED"
                      ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                      : selectedBooking.status === "COMPLETED"
                        ? "bg-indigo-500/15 border-indigo-500/30 text-indigo-300"
                        : "bg-rose-500/15 border-rose-500/30 text-rose-300"
                  }`}
                >
                  <p className="font-semibold text-sm">
                    {selectedBooking.status}
                  </p>
                  {selectedBooking.confirmed_at && (
                    <p className="text-xs opacity-90 mt-1">
                      Confirmed{" "}
                      {formatDate(selectedBooking.confirmed_at, shop?.timezone)}
                    </p>
                  )}
                  {selectedBooking.rejection_reason && (
                    <p className="text-xs opacity-90 mt-1">
                      Reason: {selectedBooking.rejection_reason}
                    </p>
                  )}
                </div>

                {selectedBooking.status === "CONFIRMED" &&
                  selectedBooking.assigned_driver && (
                    <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                          <User
                            className="w-5 h-5 text-emerald-300"
                            aria-hidden="true"
                          />
                        </div>
                        <div>
                          <p className="font-medium text-slate-50">
                            {selectedBooking.assigned_driver.name}
                          </p>
                          <p className="text-xs text-slate-300">
                            {selectedBooking.assigned_driver.phone}
                          </p>
                        </div>
                      </div>
                      <Badge variant="success">Assigned</Badge>
                    </div>
                  )}
              </div>
            )}

            {selectedBooking.status === "CONFIRMED" && (
              <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 mt-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                  Assign Driver
                </h4>
                {selectedBooking.assigned_driver ? (
                  <p className="text-sm text-slate-200">
                    Assigned to {selectedBooking.assigned_driver.name}
                  </p>
                ) : (
                  <div className="flex gap-2">
                    <select
                      value={selectedDriverId}
                      onChange={(e) => setSelectedDriverId(e.target.value)}
                      aria-label="Select driver to assign"
                      className="flex-1 h-10 px-3 rounded-xl bg-[#111726] border border-slate-800/90 text-sm text-slate-50 focus:outline-none focus:border-indigo-400"
                    >
                      <option value="">Select a driver...</option>
                      {drivers
                        .filter((d) => d.status === "ACTIVE")
                        .map((driver) => (
                          <option key={driver.id} value={driver.id}>
                            {driver.name} - {driver.phone}
                          </option>
                        ))}
                    </select>
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      onClick={() => {
                        if (selectedDriverId && selectedBooking.id) {
                          handleAssignDriver(
                            selectedBooking.id,
                            selectedDriverId
                          );
                        } else {
                          setError(
                            "Please select a driver and ensure booking has valid ID"
                          );
                          setErrorType("validation");
                        }
                      }}
                      disabled={!selectedDriverId || actionLoading}
                    >
                      Assign
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Driver Modal */}
      {showAddDriverModal && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 overlay"
          onClick={() => setShowAddDriverModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cab-add-driver-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-md w-full"
          >
            <h3
              id="cab-add-driver-modal-title"
              className="text-lg font-bold text-slate-50 mb-4"
            >
              Add New Driver
            </h3>

            <div className="space-y-4">
              <Input
                id="cab-driver-name"
                label="Name *"
                type="text"
                value={newDriverName}
                onChange={(e) => setNewDriverName(e.target.value)}
                placeholder="Driver's full name"
              />
              <Input
                id="cab-driver-phone"
                label="Phone *"
                type="tel"
                value={newDriverPhone}
                onChange={(e) => setNewDriverPhone(e.target.value)}
                placeholder="+1 555-123-4567"
              />
              <Input
                id="cab-driver-whatsapp"
                label="WhatsApp (optional)"
                type="tel"
                value={newDriverWhatsapp}
                onChange={(e) => setNewDriverWhatsapp(e.target.value)}
                placeholder="+1 555-123-4567"
              />
            </div>

            <div className="flex gap-3 mt-6">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleAddDriver}
                disabled={driverLoading || !newDriverName || !newDriverPhone}
                loading={driverLoading}
                className="flex-1"
              >
                Add Driver
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setShowAddDriverModal(false);
                  setNewDriverName("");
                  setNewDriverPhone("");
                  setNewDriverWhatsapp("");
                }}
                className="flex-1"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {showRejectModal && selectedBooking && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 overlay"
          onClick={() => setShowRejectModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cab-reject-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-md w-full space-y-4"
          >
            <h3
              id="cab-reject-modal-title"
              className="text-lg font-bold text-slate-50"
            >
              Reject Booking?
            </h3>
            <p className="text-sm text-slate-300">
              Please provide a reason for rejecting this booking request.
            </p>
            <Textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason for rejection (optional)"
              aria-label="Reason for rejection"
              rows={3}
            />
            <div className="flex gap-3">
              <Button
                type="button"
                variant="danger"
                size="md"
                onClick={() => handleReject(selectedBooking.id)}
                disabled={actionLoading}
                className="flex-1"
              >
                {actionLoading ? "Rejecting..." : "Confirm Rejection"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setShowRejectModal(false);
                  setRejectReason("");
                }}
                className="flex-1"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Pricing Settings Modal */}
      {showPricingModal && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 overlay"
          onClick={() => setShowPricingModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cab-pricing-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-lg w-full relative max-h-[90vh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setShowPricingModal(false)}
              aria-label="Close pricing settings dialog"
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>

            <h2
              id="cab-pricing-modal-title"
              className="text-lg font-bold text-slate-50 mb-5"
            >
              Pricing Settings
            </h2>
            <PricingSettings slug={slug} />
          </div>
        </div>
      )}

      {/* Driver Schedule Modal */}
      {selectedDriver && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 overlay"
          onClick={() => {
            setSelectedDriver(null);
            setDriverBookings([]);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cab-driver-schedule-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-2xl w-full relative max-h-[90vh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedDriver(null);
                setDriverBookings([]);
              }}
              aria-label="Close driver schedule dialog"
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="mb-6 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
                <User className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="cab-driver-schedule-modal-title"
                  className="text-xl font-bold text-slate-50"
                >
                  {selectedDriver.name}
                </h2>
                <div className="flex items-center gap-3 text-sm text-slate-300 mt-0.5">
                  <span className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    {selectedDriver.phone}
                  </span>
                  <Badge
                    variant={
                      selectedDriver.status === "ACTIVE" ? "success" : "neutral"
                    }
                  >
                    {selectedDriver.status}
                  </Badge>
                </div>
              </div>
            </div>

            <h3 className="text-sm font-semibold text-slate-50 mb-4 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-300" aria-hidden="true" />
              Scheduled Rides ({driverBookings.length})
            </h3>

            {driverBookingsLoading ? (
              <div className="text-center py-8">
                <Loader2
                  className="w-6 h-6 text-indigo-400 animate-spin mx-auto mb-2"
                  aria-hidden="true"
                />
                <p className="text-sm text-slate-300">Loading schedule...</p>
              </div>
            ) : driverBookings.length === 0 ? (
              <div className="text-center py-8 rounded-xl bg-[#182034] border border-slate-700/80">
                <Calendar
                  className="w-10 h-10 text-slate-400 mx-auto mb-2"
                  aria-hidden="true"
                />
                <p className="text-sm text-slate-300">
                  No bookings assigned yet
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {driverBookings.map((booking) => (
                  <div
                    key={booking.id}
                    className="rounded-xl p-4 bg-[#182034] border border-slate-700/80"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-medium text-slate-50">
                          <Clock
                            className="w-4 h-4 text-indigo-300"
                            aria-hidden="true"
                          />
                          <span>
                            {new Date(booking.pickup_time).toLocaleString(
                              "en-US",
                              {
                                timeZone: normalizeTimeZone(shop?.timezone),
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                                hour12: true,
                              }
                            )}
                          </span>
                        </div>
                        <div className="flex items-start gap-2 text-xs text-slate-200">
                          <MapPin
                            className="w-3.5 h-3.5 text-emerald-300 mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{booking.pickup_text}</span>
                        </div>
                        <div className="flex items-start gap-2 text-xs text-slate-200">
                          <MapPin
                            className="w-3.5 h-3.5 text-rose-300 mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{booking.drop_text}</span>
                        </div>
                      </div>

                      <div className="text-right space-y-1">
                        {booking.vehicle_type && (
                          <Badge variant="neutral">
                            {booking.vehicle_type === "SEDAN_4"
                              ? "Sedan"
                              : booking.vehicle_type === "SUV"
                                ? "SUV"
                                : "Van"}
                          </Badge>
                        )}
                        {booking.final_price && (
                          <div className="text-indigo-300 font-semibold tabular-nums">
                            ${booking.final_price.toFixed(2)}
                          </div>
                        )}
                      </div>
                    </div>

                    {booking.customer_name && (
                      <div className="flex items-center gap-2 text-xs text-slate-400 pt-2 mt-2 border-t border-slate-700/80">
                        <User className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{booking.customer_name}</span>
                        {booking.customer_phone && (
                          <span className="ml-auto">
                            {booking.customer_phone}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
