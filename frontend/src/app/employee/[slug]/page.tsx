"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FileText,
  Heart,
  Image as ImageIcon,
  Loader2,
  LogOut,
  Mail,
  Phone,
  Play,
  Send,
  Star,
  Timer,
  User,
  Users,
  XCircle,
} from "lucide-react";
import { BackendWakeupBanner } from "@/components/BackendWakeupBanner";
import {
  Badge,
  Button,
  Card,
  Input,
  PortalHeader,
  Textarea,
} from "@/components/ui";
import {
  addDaysToDateString,
  DEFAULT_SHOP_TIMEZONE,
  formatDateInTimeZone,
  getDateInTimeZone,
  getTimeZoneShortLabel,
  normalizeTimeZone,
} from "@/lib/timezone";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "/api/backend";

type Stylist = {
  id: number;
  name: string;
};

type CustomerPreferences = {
  preferred_stylist?: boolean;
  total_visits?: number;
  preferred_style_text?: string | null;
  preferred_style_image_url?: string | null;
};

type CustomerBookingPreferences = {
  is_preferred_stylist: boolean;
  visits_with_stylist: number;
  total_visits_to_shop: number;
  preferred_style_text?: string | null;
  preferred_style_image_url?: string | null;
  booking_preferred_style_text?: string | null;
  booking_preferred_style_image_url?: string | null;
};

type CustomerPreferencesResponse = {
  customer_name: string;
  customer_email?: string | null;
  customer_phone?: string | null;
  has_preferences: boolean;
  preferences?: CustomerBookingPreferences | null;
};

type ScheduleBooking = {
  id: string;
  service_name: string;
  secondary_service_name?: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email?: string | null;
  start_time: string;
  end_time: string;
  start_at_utc: string;
  end_at_utc: string;
  appointment_status: string;
  acknowledged: boolean;
  internal_notes: string | null;
  customer_preferences?: CustomerPreferences | null;
};

type ScheduleResponse = {
  stylist_id: number;
  stylist_name: string;
  shop_slug: string;
  shop_name: string;
  date: string;
  bookings: ScheduleBooking[];
};

type TimeOffRequest = {
  id: number;
  stylist_id: number;
  start_date: string;
  end_date: string;
  reason: string | null;
  status: string;
  created_at: string;
  reviewed_at: string | null;
  reviewer: string | null;
};

const STATUS_BADGE_VARIANT: Record<
  string,
  "accent" | "success" | "warning" | "danger" | "neutral"
> = {
  SCHEDULED: "accent",
  IN_PROGRESS: "success",
  RUNNING_LATE: "warning",
  COMPLETED: "success",
  NO_SHOW: "danger",
};

const STATUS_ICONS: Record<string, React.ReactNode> = {
  SCHEDULED: <Clock className="w-3.5 h-3.5" aria-hidden="true" />,
  IN_PROGRESS: <Play className="w-3.5 h-3.5" aria-hidden="true" />,
  RUNNING_LATE: <Timer className="w-3.5 h-3.5" aria-hidden="true" />,
  COMPLETED: <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />,
  NO_SHOW: <XCircle className="w-3.5 h-3.5" aria-hidden="true" />,
};

const TIME_OFF_BADGE_VARIANT: Record<string, "warning" | "success" | "danger"> =
  {
    PENDING: "warning",
    APPROVED: "success",
    REJECTED: "danger",
  };

export default function ShopScopedEmployeePage() {
  const params = useParams();
  const router = useRouter();
  const shopSlug = params.slug as string;

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [stylistName, setStylistName] = useState<string>("");
  const [shopName, setShopName] = useState<string>("");
  const [shopTimezone, setShopTimezone] = useState<string>(
    DEFAULT_SHOP_TIMEZONE
  );
  const shopTzLabel = getTimeZoneShortLabel(shopTimezone);

  const [stylists, setStylists] = useState<Stylist[]>([]);
  const [selectedStylistId, setSelectedStylistId] = useState<number | null>(
    null
  );
  const [pin, setPin] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const [scheduleDate, setScheduleDate] = useState(() =>
    getDateInTimeZone(DEFAULT_SHOP_TIMEZONE)
  );
  const [schedule, setSchedule] = useState<ScheduleResponse | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [notesValue, setNotesValue] = useState("");

  const [showPreferences, setShowPreferences] = useState<string | null>(null);
  const [preferencesData, setPreferencesData] =
    useState<CustomerPreferencesResponse | null>(null);
  const [preferencesLoading, setPreferencesLoading] = useState(false);

  const [timeOffRequests, setTimeOffRequests] = useState<TimeOffRequest[]>([]);
  const [timeOffLoading, setTimeOffLoading] = useState(false);
  const [showTimeOffForm, setShowTimeOffForm] = useState(false);
  const [timeOffStartDate, setTimeOffStartDate] = useState("");
  const [timeOffEndDate, setTimeOffEndDate] = useState("");
  const [timeOffReason, setTimeOffReason] = useState("");
  const [timeOffSubmitting, setTimeOffSubmitting] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && shopSlug) {
      const savedToken = localStorage.getItem(`employee_token_${shopSlug}`);
      const savedId = localStorage.getItem(`employee_stylist_id_${shopSlug}`);
      const savedName = localStorage.getItem(
        `employee_stylist_name_${shopSlug}`
      );
      const savedShopName = localStorage.getItem(
        `employee_shop_name_${shopSlug}`
      );
      if (savedToken && savedId) {
        setToken(savedToken);
        setStylistName(savedName || "");
        setShopName(savedShopName || shopSlug);
        setIsLoggedIn(true);
      }
    }
  }, [shopSlug]);

  const handleLogout = useCallback(() => {
    setIsLoggedIn(false);
    setToken(null);
    setStylistName("");
    setShopName("");
    setSchedule(null);
    setTimeOffRequests([]);
    localStorage.removeItem(`employee_token_${shopSlug}`);
    localStorage.removeItem(`employee_stylist_id_${shopSlug}`);
    localStorage.removeItem(`employee_stylist_name_${shopSlug}`);
    localStorage.removeItem(`employee_shop_name_${shopSlug}`);
  }, [shopSlug]);

  const fetchStylists = useCallback(async () => {
    try {
      const res = await fetch(
        `${API_BASE}/s/${shopSlug}/employee/stylists-for-login`
      );
      if (res.ok) {
        const data: Stylist[] = await res.json();
        setStylists(data);
        if (data.length > 0) {
          setSelectedStylistId(data[0].id);
        }
      } else if (res.status === 404) {
        setLoginError("Shop not found. Please check the URL.");
      }
    } catch (err) {
      console.error("Failed to fetch stylists:", err);
      setLoginError("Connection error. Please try again.");
    }
  }, [shopSlug]);

  const fetchSchedule = useCallback(async () => {
    setScheduleLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/s/${shopSlug}/employee/schedule?date_str=${scheduleDate}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.ok) {
        const data: ScheduleResponse = await res.json();
        setSchedule(data);
      } else if (res.status === 401) {
        handleLogout();
      }
    } catch (err) {
      console.error("Failed to fetch schedule:", err);
    } finally {
      setScheduleLoading(false);
    }
  }, [shopSlug, scheduleDate, token, handleLogout]);

  const fetchTimeOffRequests = useCallback(async () => {
    setTimeOffLoading(true);
    try {
      const res = await fetch(`${API_BASE}/s/${shopSlug}/employee/time-off`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data: TimeOffRequest[] = await res.json();
        setTimeOffRequests(data);
      }
    } catch (err) {
      console.error("Failed to fetch time-off requests:", err);
    } finally {
      setTimeOffLoading(false);
    }
  }, [shopSlug, token]);

  useEffect(() => {
    if (!shopSlug) return;
    let cancelled = false;
    fetch(`${API_BASE}/s/${shopSlug}/info`)
      .then((res) => (res.ok ? res.json() : null))
      .then((info) => {
        if (!cancelled && info?.timezone) {
          const normalizedTz = normalizeTimeZone(info.timezone);
          setShopTimezone(normalizedTz);
          setScheduleDate((prev) =>
            prev === getDateInTimeZone(DEFAULT_SHOP_TIMEZONE)
              ? getDateInTimeZone(normalizedTz)
              : prev
          );
        }
      })
      .catch(() => {
        // Fallback silently to DEFAULT_SHOP_TIMEZONE
      });
    return () => {
      cancelled = true;
    };
  }, [shopSlug]);

  useEffect(() => {
    if (!isLoggedIn && shopSlug) {
      fetchStylists();
    }
  }, [isLoggedIn, shopSlug, fetchStylists]);

  useEffect(() => {
    if (isLoggedIn && token && shopSlug) {
      fetchSchedule();
    }
  }, [isLoggedIn, token, shopSlug, fetchSchedule]);

  useEffect(() => {
    if (isLoggedIn && token && shopSlug) {
      fetchTimeOffRequests();
    }
  }, [isLoggedIn, token, shopSlug, fetchTimeOffRequests]);

  async function handleLogin() {
    if (!selectedStylistId || !pin.trim()) {
      setLoginError("Please select your name and enter your PIN");
      return;
    }
    setLoginLoading(true);
    setLoginError("");
    try {
      const res = await fetch(`${API_BASE}/s/${shopSlug}/employee/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stylist_id: selectedStylistId, pin }),
      });
      if (!res.ok) {
        const data = await res.json();
        setLoginError(data.detail || "Login failed");
        return;
      }
      const data = await res.json();
      setToken(data.token);
      setStylistName(data.stylist_name);
      setShopName(data.shop_name);
      setIsLoggedIn(true);
      localStorage.setItem(`employee_token_${shopSlug}`, data.token);
      localStorage.setItem(
        `employee_stylist_id_${shopSlug}`,
        data.stylist_id.toString()
      );
      localStorage.setItem(`employee_stylist_name_${shopSlug}`, data.stylist_name);
      localStorage.setItem(`employee_shop_name_${shopSlug}`, data.shop_name);
      setPin("");
    } catch {
      setLoginError("Connection error. Please try again.");
    } finally {
      setLoginLoading(false);
    }
  }

  async function acknowledgeBooking(bookingId: string) {
    setActionLoading(bookingId);
    try {
      const res = await fetch(
        `${API_BASE}/s/${shopSlug}/employee/bookings/${bookingId}/acknowledge`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        }
      );
      if (res.ok) {
        fetchSchedule();
      }
    } catch (err) {
      console.error("Failed to acknowledge booking:", err);
    } finally {
      setActionLoading(null);
    }
  }

  async function updateStatus(bookingId: string, status: string) {
    setActionLoading(bookingId);
    try {
      const res = await fetch(
        `${API_BASE}/s/${shopSlug}/employee/bookings/${bookingId}/status`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ booking_id: bookingId, status }),
        }
      );
      if (res.ok) {
        fetchSchedule();
      }
    } catch (err) {
      console.error("Failed to update status:", err);
    } finally {
      setActionLoading(null);
    }
  }

  async function saveNotes(bookingId: string) {
    setActionLoading(bookingId);
    try {
      const res = await fetch(
        `${API_BASE}/s/${shopSlug}/employee/bookings/${bookingId}/notes`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ booking_id: bookingId, notes: notesValue }),
        }
      );
      if (res.ok) {
        fetchSchedule();
        setEditingNotesId(null);
        setNotesValue("");
      }
    } catch (err) {
      console.error("Failed to save notes:", err);
    } finally {
      setActionLoading(null);
    }
  }

  async function fetchCustomerPreferences(bookingId: string) {
    setShowPreferences(bookingId);
    setPreferencesLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/s/${shopSlug}/employee/customer/${bookingId}/preferences`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.ok) {
        const data = await res.json();
        setPreferencesData(data);
      }
    } catch (err) {
      console.error("Failed to fetch preferences:", err);
    } finally {
      setPreferencesLoading(false);
    }
  }

  async function submitTimeOffRequest() {
    if (!timeOffStartDate || !timeOffEndDate) {
      return;
    }
    setTimeOffSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/s/${shopSlug}/employee/time-off`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          start_date: timeOffStartDate,
          end_date: timeOffEndDate,
          reason: timeOffReason || null,
        }),
      });
      if (res.ok) {
        fetchTimeOffRequests();
        setShowTimeOffForm(false);
        setTimeOffStartDate("");
        setTimeOffEndDate("");
        setTimeOffReason("");
      }
    } catch (err) {
      console.error("Failed to submit time-off request:", err);
    } finally {
      setTimeOffSubmitting(false);
    }
  }

  function changeDate(delta: number) {
    setScheduleDate((prev) => addDaysToDateString(prev, delta));
  }

  function formatDateDisplay(dateStr: string) {
    const todayStr = getDateInTimeZone(shopTimezone);
    if (dateStr === todayStr) {
      return "Today";
    }
    if (dateStr === addDaysToDateString(todayStr, 1)) {
      return "Tomorrow";
    }
    return formatDateInTimeZone(dateStr, shopTimezone, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  }

  // Login Screen
  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
        <BackendWakeupBanner />
        <PortalHeader
          subtitle={`Employee Portal · ${shopSlug}`}
          rightSlot={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => router.push("/employee")}
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Change Shop
            </Button>
          }
        />

        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <Card className="w-full max-w-sm p-6 sm:p-8 shadow-2xl">
            <div className="text-center mb-6">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 mb-4">
                <Users className="w-7 h-7" aria-hidden="true" />
              </div>
              <h1 className="text-2xl font-bold text-slate-50">
                Employee Portal
              </h1>
              <p className="text-sm text-slate-300 mt-1">
                <span className="text-indigo-300 font-medium">{shopSlug}</span>{" "}
                · Sign in to view your schedule
              </p>
              {shopSlug === "atelier-studio" && (
                <div className="mt-3">
                  <Badge variant="accent">Demo PIN: 1234</Badge>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleLogin();
              }}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="employee-stylist-select"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Select Your Name
                </label>
                <select
                  id="employee-stylist-select"
                  value={selectedStylistId || ""}
                  onChange={(e) => setSelectedStylistId(Number(e.target.value))}
                  className="w-full h-10 px-3.5 rounded-xl bg-[#182034] border border-slate-700/80 text-sm text-slate-50 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/25"
                >
                  <option value="" disabled>
                    Select...
                  </option>
                  {stylists.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <Input
                id="employee-pin-input"
                label="PIN"
                type="password"
                autoComplete="one-time-code"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="4-digit PIN"
                maxLength={8}
                className="h-12 text-center text-xl tracking-[0.4em]"
              />

              {loginError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 text-rose-300 text-xs bg-rose-500/15 border border-rose-500/30 rounded-xl px-3.5 py-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{loginError}</span>
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={loginLoading}
                disabled={loginLoading || !selectedStylistId || !pin}
                className="w-full"
              >
                Sign In
              </Button>
            </form>

            {stylists.length === 0 && !loginError && (
              <p className="text-center text-xs text-slate-400 mt-5">
                No employees have PINs set up yet. Contact your manager.
              </p>
            )}
          </Card>
        </main>
      </div>
    );
  }

  // Logged-In Dashboard
  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
      <PortalHeader
        subtitle={`${stylistName} · ${shopName}`}
        badge={shopTzLabel}
        maxWidthClassName="max-w-4xl"
        rightSlot={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleLogout}
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Sign Out</span>
          </Button>
        }
      />

      <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* Identity Summary + Date Controls */}
        <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
              <User className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-50">
                {stylistName}
              </h1>
              <p className="text-xs text-slate-300 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                <span>{shopName}</span>
                <span>·</span>
                <span>{shopTzLabel}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => changeDate(-1)}
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </Button>
            <div className="flex items-center gap-2 px-3.5 h-8 rounded-lg bg-[#182034] border border-slate-700/80 text-xs font-medium text-slate-50">
              <Calendar className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
              <span>{formatDateDisplay(scheduleDate)}</span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => changeDate(1)}
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        </Card>

        {/* Schedule Section */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-slate-50 flex items-center gap-2">
              <Clock className="w-5 h-5 text-indigo-300" aria-hidden="true" />
              Today&apos;s Schedule
            </h2>
            {scheduleLoading && (
              <Loader2
                className="w-5 h-5 text-indigo-400 animate-spin"
                aria-hidden="true"
              />
            )}
          </div>

          {!scheduleLoading && schedule?.bookings.length === 0 && (
            <div className="text-center py-10">
              <Calendar
                className="w-10 h-10 text-slate-400 mx-auto mb-2"
                aria-hidden="true"
              />
              <p className="text-sm text-slate-300">
                No appointments scheduled for this day
              </p>
            </div>
          )}

          <div className="space-y-4">
            {schedule?.bookings.map((booking) => {
              const badgeVariant =
                STATUS_BADGE_VARIANT[booking.appointment_status] || "accent";
              const isLoading = actionLoading === booking.id;
              const hasPreferences =
                booking.customer_preferences &&
                (booking.customer_preferences.preferred_stylist ||
                  booking.customer_preferences.preferred_style_text ||
                  booking.customer_preferences.preferred_style_image_url);

              return (
                <div
                  key={booking.id}
                  className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 hover:border-slate-600 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                    <div className="shrink-0 sm:w-28">
                      <div className="text-base font-bold text-slate-50 tabular-nums">
                        {booking.start_time}
                      </div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        to {booking.end_time} {shopTzLabel}
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <h3 className="text-slate-50 font-semibold">
                          {booking.service_name}
                          {booking.secondary_service_name && (
                            <span className="text-slate-300">
                              {" "}
                              + {booking.secondary_service_name}
                            </span>
                          )}
                        </h3>
                        <Badge variant={badgeVariant}>
                          {STATUS_ICONS[booking.appointment_status]}
                          {booking.appointment_status.replace("_", " ")}
                        </Badge>
                        {booking.acknowledged && (
                          <Badge variant="success">
                            <Check className="w-3 h-3" aria-hidden="true" />
                            Acknowledged
                          </Badge>
                        )}
                        {hasPreferences && (
                          <Badge variant="accent">
                            <Heart className="w-3 h-3" aria-hidden="true" />
                            Preferences
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300 mb-3">
                        <span className="flex items-center gap-1.5">
                          <User className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                          {booking.customer_name || "Guest"}
                        </span>
                        {booking.customer_phone && (
                          <a
                            href={`tel:${booking.customer_phone}`}
                            className="flex items-center gap-1.5 hover:text-indigo-300 transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                            {booking.customer_phone}
                          </a>
                        )}
                        {booking.customer_email && (
                          <a
                            href={`mailto:${booking.customer_email}`}
                            className="flex items-center gap-1.5 hover:text-indigo-300 transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                            {booking.customer_email}
                          </a>
                        )}
                      </div>

                      {booking.customer_preferences && (
                        <div className="mb-3 p-3 rounded-xl bg-[#111726] border border-slate-800/90">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-2 text-xs">
                              {booking.customer_preferences.preferred_stylist && (
                                <span className="flex items-center gap-1 text-indigo-300 font-medium">
                                  <Star className="w-3.5 h-3.5" aria-hidden="true" />
                                  Your Regular
                                </span>
                              )}
                              {booking.customer_preferences.total_visits &&
                                booking.customer_preferences.total_visits > 0 && (
                                  <span className="text-slate-300">
                                    {booking.customer_preferences.total_visits}{" "}
                                    visits
                                  </span>
                                )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                fetchCustomerPreferences(booking.id)
                              }
                              className="text-xs font-medium text-indigo-300 hover:text-indigo-200 transition-colors cursor-pointer"
                            >
                              View Details
                            </button>
                          </div>
                          {booking.customer_preferences.preferred_style_text && (
                            <p className="text-xs text-slate-300 mt-1 truncate">
                              &quot;
                              {booking.customer_preferences.preferred_style_text}
                              &quot;
                            </p>
                          )}
                        </div>
                      )}

                      {editingNotesId === booking.id ? (
                        <div className="mb-3 space-y-2">
                          <Textarea
                            value={notesValue}
                            onChange={(e) => setNotesValue(e.target.value)}
                            placeholder="Add internal notes..."
                            rows={2}
                          />
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingNotesId(null);
                                setNotesValue("");
                              }}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              onClick={() => saveNotes(booking.id)}
                              disabled={isLoading}
                            >
                              {isLoading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              Save
                            </Button>
                          </div>
                        </div>
                      ) : booking.internal_notes ? (
                        <div
                          className="mb-3 p-3 rounded-xl bg-[#111726] border border-slate-800/90 text-xs text-slate-300 cursor-pointer hover:border-slate-700 transition-colors"
                          onClick={() => {
                            setEditingNotesId(booking.id);
                            setNotesValue(booking.internal_notes || "");
                          }}
                        >
                          <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            Notes
                          </div>
                          {booking.internal_notes}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNotesId(booking.id);
                            setNotesValue("");
                          }}
                          className="text-xs text-slate-400 hover:text-slate-200 mb-3 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          Add notes
                        </button>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {!booking.acknowledged && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => acknowledgeBooking(booking.id)}
                            disabled={isLoading}
                            className="bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25"
                          >
                            {isLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            Acknowledge
                          </Button>
                        )}

                        {booking.appointment_status !== "COMPLETED" &&
                          booking.appointment_status !== "NO_SHOW" && (
                            <div className="flex flex-wrap items-center gap-2">
                              {booking.appointment_status === "SCHEDULED" && (
                                <Button
                                  type="button"
                                  variant="primary"
                                  size="sm"
                                  onClick={() =>
                                    updateStatus(booking.id, "IN_PROGRESS")
                                  }
                                  disabled={isLoading}
                                >
                                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                                  Start
                                </Button>
                              )}
                              {booking.appointment_status === "IN_PROGRESS" && (
                                <>
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() =>
                                      updateStatus(booking.id, "RUNNING_LATE")
                                    }
                                    disabled={isLoading}
                                    className="bg-amber-500/15 border-amber-500/30 text-amber-300 hover:bg-amber-500/25"
                                  >
                                    <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                                    Running Late
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() =>
                                      updateStatus(booking.id, "COMPLETED")
                                    }
                                    disabled={isLoading}
                                    className="bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25"
                                  >
                                    <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                    Complete
                                  </Button>
                                </>
                              )}
                              {booking.appointment_status ===
                                "RUNNING_LATE" && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() =>
                                    updateStatus(booking.id, "COMPLETED")
                                  }
                                  disabled={isLoading}
                                  className="bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25"
                                >
                                  <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                  Complete
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                onClick={() =>
                                  updateStatus(booking.id, "NO_SHOW")
                                }
                                disabled={isLoading}
                              >
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                No-Show
                              </Button>
                            </div>
                          )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Time Off Section */}
        <Card className="p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-semibold text-slate-50 flex items-center gap-2">
              <CalendarPlus
                className="w-5 h-5 text-indigo-300"
                aria-hidden="true"
              />
              Time Off Requests
            </h2>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setShowTimeOffForm(!showTimeOffForm)}
            >
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Request Time Off
            </Button>
          </div>

          {showTimeOffForm && (
            <div className="rounded-xl p-4 mb-4 bg-[#182034] border border-slate-700/80 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Start Date"
                  type="date"
                  value={timeOffStartDate}
                  onChange={(e) => setTimeOffStartDate(e.target.value)}
                />
                <Input
                  label="End Date"
                  type="date"
                  value={timeOffEndDate}
                  onChange={(e) => setTimeOffEndDate(e.target.value)}
                />
              </div>
              <Input
                label="Reason (optional)"
                type="text"
                value={timeOffReason}
                onChange={(e) => setTimeOffReason(e.target.value)}
                placeholder="e.g., Vacation, Personal day"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowTimeOffForm(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={submitTimeOffRequest}
                  disabled={
                    timeOffSubmitting || !timeOffStartDate || !timeOffEndDate
                  }
                  loading={timeOffSubmitting}
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  Submit Request
                </Button>
              </div>
            </div>
          )}

          {timeOffLoading ? (
            <div className="text-center py-8">
              <Loader2
                className="w-6 h-6 text-indigo-400 animate-spin mx-auto"
                aria-hidden="true"
              />
            </div>
          ) : timeOffRequests.length === 0 ? (
            <div className="text-center py-6 text-sm text-slate-400">
              No time off requests yet
            </div>
          ) : (
            <div className="space-y-3">
              {timeOffRequests.map((request) => (
                <div
                  key={request.id}
                  className="rounded-xl p-4 bg-[#182034] border border-slate-700/80"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-slate-50 font-medium text-sm">
                          {new Date(request.start_date).toLocaleDateString(
                            "en-US",
                            { month: "short", day: "numeric" }
                          )}
                          {request.start_date !== request.end_date && (
                            <>
                              {" - "}
                              {new Date(request.end_date).toLocaleDateString(
                                "en-US",
                                { month: "short", day: "numeric" }
                              )}
                            </>
                          )}
                        </span>
                        <Badge
                          variant={
                            TIME_OFF_BADGE_VARIANT[request.status] || "warning"
                          }
                        >
                          {request.status}
                        </Badge>
                      </div>
                      {request.reason && (
                        <p className="text-xs text-slate-300 mt-1">
                          {request.reason}
                        </p>
                      )}
                      {request.reviewed_at && (
                        <p className="text-xs text-slate-400 mt-1">
                          Reviewed by {request.reviewer || "Owner"} on{" "}
                          {new Date(request.reviewed_at).toLocaleDateString()}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </main>

      {/* Customer Preferences Modal */}
      {showPreferences && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 overlay"
          onClick={() => {
            setShowPreferences(null);
            setPreferencesData(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="emp-preferences-title"
            className="bg-[#111726] border border-slate-800/90 rounded-2xl p-6 max-w-md w-full max-h-[80vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3
                id="emp-preferences-title"
                className="text-lg font-semibold text-slate-50 flex items-center gap-2"
              >
                <Heart className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                Customer Preferences
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowPreferences(null);
                  setPreferencesData(null);
                }}
                aria-label="Close customer preferences dialog"
                className="text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
              >
                <XCircle className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {preferencesLoading ? (
              <div className="text-center py-8">
                <Loader2
                  className="w-6 h-6 text-indigo-400 animate-spin mx-auto"
                  aria-hidden="true"
                />
              </div>
            ) : preferencesData ? (
              <div className="space-y-4">
                <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Customer
                  </h4>
                  <p className="text-sm font-medium text-slate-50">
                    {preferencesData.customer_name}
                  </p>
                  {preferencesData.customer_email && (
                    <p className="text-xs text-slate-300 mt-0.5">
                      {preferencesData.customer_email}
                    </p>
                  )}
                  {preferencesData.customer_phone && (
                    <p className="text-xs text-slate-300">
                      {preferencesData.customer_phone}
                    </p>
                  )}
                </div>

                {preferencesData.has_preferences &&
                  preferencesData.preferences && (
                    <>
                      <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                          Visit History
                        </h4>
                        <div className="flex flex-wrap items-center gap-3 text-sm">
                          {preferencesData.preferences.is_preferred_stylist && (
                            <span className="flex items-center gap-1 text-indigo-300 font-medium">
                              <Star className="w-4 h-4" aria-hidden="true" />
                              Your Regular
                            </span>
                          )}
                          <span className="text-slate-300">
                            {preferencesData.preferences.visits_with_stylist}{" "}
                            visits with you
                          </span>
                          <span className="text-slate-400">
                            {preferencesData.preferences.total_visits_to_shop}{" "}
                            total visits
                          </span>
                        </div>
                      </div>

                      {(preferencesData.preferences.preferred_style_text ||
                        preferencesData.preferences
                          .booking_preferred_style_text) && (
                        <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 space-y-2">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                            Style Preferences
                          </h4>
                          {preferencesData.preferences
                            .booking_preferred_style_text && (
                            <div>
                              <span className="text-xs text-slate-400">
                                This booking:
                              </span>
                              <p className="text-sm text-slate-200 mt-0.5">
                                &quot;
                                {
                                  preferencesData.preferences
                                    .booking_preferred_style_text
                                }
                                &quot;
                              </p>
                            </div>
                          )}
                          {preferencesData.preferences.preferred_style_text &&
                            preferencesData.preferences.preferred_style_text !==
                              preferencesData.preferences
                                .booking_preferred_style_text && (
                              <div>
                                <span className="text-xs text-slate-400">
                                  Saved preference:
                                </span>
                                <p className="text-sm text-slate-200 mt-0.5">
                                  &quot;
                                  {
                                    preferencesData.preferences
                                      .preferred_style_text
                                  }
                                  &quot;
                                </p>
                              </div>
                            )}
                        </div>
                      )}

                      {(preferencesData.preferences.preferred_style_image_url ||
                        preferencesData.preferences
                          .booking_preferred_style_image_url) && (
                        <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                            <ImageIcon className="w-4 h-4" aria-hidden="true" />
                            Reference Image
                          </h4>
                          {/* eslint-disable-next-line @next/next/no-img-element -- dynamic customer style reference URL */}
                          <img
                            src={
                              (preferencesData.preferences
                                .booking_preferred_style_image_url ||
                                preferencesData.preferences
                                  .preferred_style_image_url) ??
                              undefined
                            }
                            alt="Style reference"
                            className="w-full rounded-lg max-h-64 object-cover"
                          />
                        </div>
                      )}
                    </>
                  )}

                {!preferencesData.has_preferences && (
                  <p className="text-center py-4 text-sm text-slate-400">
                    No saved preferences for this customer
                  </p>
                )}
              </div>
            ) : (
              <p className="text-center py-8 text-sm text-slate-400">
                Failed to load preferences
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
