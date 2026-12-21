"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import {
  AlertCircle,
  BarChart3,
  Car,
  Check,
  Clock,
  DollarSign,
  Edit2,
  Loader2,
  LogIn,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  getApiBase,
  getErrorMessage,
  getServices,
  getShopBySlug,
  getShopInfo,
  getStylists,
  isApiError,
  type Service,
  type Shop,
  type Stylist,
} from "@/lib/api";
import {
  useOwnerAnalytics,
  useOwnerAuditLog,
  useOwnerCallSummaries,
  useOwnerCustomerLookup,
  useOwnerPinManagement,
  useOwnerPromos,
  useOwnerSchedule,
  useOwnerServiceBookings,
  useOwnerStylistTimeOff,
  useOwnerTimeOffRequests,
} from "@/hooks";
import {
  AnalyticsDashboard,
  AuditLogPanel,
  CallSummariesSection,
  CustomerLookupCard,
  OwnerWorkspaceShell,
  PinManagementModal,
  PinStatusButton,
  PromosTab,
  PromoWizard,
  ScheduleGrid,
  ServiceBookingBadge,
  ServiceBookingsModal,
  TimeOffApprovalCard,
  type OwnerNavSection,
} from "@/components/owner";
import AskConvo from "@/components/AskConvo";
import {
  Button,
  Card,
  CardContent,
  Input,
  LinkButton,
  PortalHeader,
} from "@/components/ui";
import type { OwnerService, OwnerStylist } from "@/lib/owner-types";
import {
  formatDateLabel,
  formatDuration,
  formatMoney,
  formatTimeLabel,
  minutesToTimeValue,
  summarizeTimeOff,
} from "@/lib/owner-utils";
import { getDateInTimeZone, normalizeTimeZone } from "@/lib/timezone";

type Role = "user" | "assistant";

type OwnerMessage = {
  id: string;
  role: Role;
  text: string;
};

type OwnerChatResponse = {
  reply: string;
  suggested_chips?: string[];
  data?: {
    services?: OwnerService[];
    stylists?: OwnerStylist[];
  };
};

function unwrapServicesList(raw: unknown): Service[] {
  const list = Array.isArray(raw)
    ? raw
    : raw &&
        typeof raw === "object" &&
        "services" in raw &&
        Array.isArray((raw as { services?: unknown[] }).services)
      ? (raw as { services: unknown[] }).services
      : [];
  return list.map((item) => {
    const record = item as Partial<Service>;
    return {
      id: Number(record.id),
      name: String(record.name ?? ""),
      duration_minutes: Number(record.duration_minutes ?? 30),
      price_cents: Number(record.price_cents ?? 0),
      description: record.description,
    };
  });
}

function unwrapStylistsList(raw: unknown): Stylist[] {
  const list = Array.isArray(raw)
    ? raw
    : raw &&
        typeof raw === "object" &&
        "stylists" in raw &&
        Array.isArray((raw as { stylists?: unknown[] }).stylists)
      ? (raw as { stylists: unknown[] }).stylists
      : [];
  return list.map((item) => {
    const record = item as Partial<Stylist>;
    return {
      id: Number(record.id),
      name: String(record.name ?? ""),
      work_start: String(record.work_start ?? "09:00").slice(0, 5),
      work_end: String(record.work_end ?? "17:00").slice(0, 5),
      specialties: Array.isArray(record.specialties) ? record.specialties : [],
      time_off_count: Number(record.time_off_count ?? 0),
    };
  });
}

export default function ShopOwnerDashboard() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const API_BASE = getApiBase();

  // Clerk Auth - primary auth source
  const {
    isLoaded: authLoaded,
    isSignedIn,
    userId: clerkUserId,
    getToken,
    signOut,
  } = useAuth();

  // Auth & Shop State
  const userId = authLoaded && isSignedIn ? clerkUserId ?? null : null;
  const [shop, setShop] = useState<Shop | null>(null);
  const [shopLoading, setShopLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);

  // Data State
  const [services, setServices] = useState<Service[]>([]);
  const [stylists, setStylists] = useState<Stylist[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // Chat State
  const [messages, setMessages] = useState<OwnerMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Welcome to your shop dashboard! I can help you manage services, stylists, and more. What would you like to do?",
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [suggestedChips, setSuggestedChips] = useState<string[]>([
    "Show my services",
    "List stylists",
    "Add a service",
  ]);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Workspace Sidebar Section
  const [activeSection, setActiveSection] =
    useState<OwnerNavSection>("overview");

  const isCabShop = shop?.category === "cab";
  const shouldLoadSalonData = !isCabShop && !isRedirecting && shop !== null;

  // Integrated hooks for all features (only for salon/service shops)
  const promos = useOwnerPromos(shouldLoadSalonData ? slug : undefined);
  const analytics = useOwnerAnalytics(shouldLoadSalonData ? slug : undefined);
  const schedule = useOwnerSchedule(
    shouldLoadSalonData ? slug : undefined,
    shop?.timezone
  );
  const pinManagement = useOwnerPinManagement(
    shouldLoadSalonData ? slug : undefined
  );
  const customerLookup = useOwnerCustomerLookup(
    shouldLoadSalonData ? slug : undefined
  );
  const callSummaries = useOwnerCallSummaries(
    shouldLoadSalonData ? slug : undefined
  );
  const timeOffRequests = useOwnerTimeOffRequests(
    shouldLoadSalonData ? slug : undefined
  );
  const serviceBookings = useOwnerServiceBookings(
    shouldLoadSalonData ? slug : undefined
  );
  const stylistTimeOff = useOwnerStylistTimeOff(
    shouldLoadSalonData ? slug : undefined,
    shop?.timezone
  );
  const auditLog = useOwnerAuditLog(
    shouldLoadSalonData ? slug : undefined
  );

  const quickActions = useMemo(
    () => [
      "Add a service",
      "Change price of a service",
      "Remove a service",
      "Add a stylist",
      "Set stylist off time",
      "Add a specialization",
      "Add promotions",
    ],
    []
  );

  const getAuthHeaders = useCallback(
    async (
      missingAuthMessage: string
    ): Promise<Record<string, string> | null> => {
      const token = isSignedIn ? await getToken() : null;
      if (!token) {
        setAuthError(missingAuthMessage);
        return null;
      }
      return {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      };
    },
    [getToken, isSignedIn]
  );

  useEffect(() => {
    async function loadShop() {
      setShopLoading(true);
      setAuthError(null);

      try {
        const shopInfo = await getShopInfo(slug);
        if (shopInfo.is_cab_service) {
          if (!isRedirecting) {
            setIsRedirecting(true);
            router.replace(shopInfo.owner_dashboard_path);
          }
          return;
        }

        const shopData = await getShopBySlug(slug);
        setShop(shopData);
        setShopLoading(false);
      } catch (err) {
        console.error("Failed to load shop:", err);
        if (isApiError(err) && err.status === 404) {
          setAuthError(
            `Shop "${slug}" not found. It may have been deleted or the URL is incorrect.`
          );
        } else {
          setAuthError(getErrorMessage(err));
        }
        setShopLoading(false);
      }
    }

    if (slug) {
      loadShop();
    }
  }, [slug, router, isRedirecting]);

  const fetchData = useCallback(async () => {
    if (!shop) return;
    setDataLoading(true);

    try {
      const [servicesData, stylistsData] = await Promise.all([
        getServices(slug),
        getStylists(slug),
      ]);
      setServices(unwrapServicesList(servicesData));
      setStylists(unwrapStylistsList(stylistsData));
    } catch (err) {
      console.error("Failed to load data:", err);
    } finally {
      setDataLoading(false);
    }
  }, [shop, slug]);

  const { fetchPromos } = promos;
  const { fetchCallSummaries } = callSummaries;
  const { fetchPendingRequests } = timeOffRequests;
  const { fetchBookingCounts } = serviceBookings;
  const { fetchAllPinStatuses } = pinManagement;
  const { fetchAuditLog } = auditLog;

  useEffect(() => {
    if (shop) {
      fetchData();
    }
  }, [shop, fetchData]);

  // Fetch authenticated owner resources once both shop and Clerk session are ready
  useEffect(() => {
    if (shop && authLoaded && isSignedIn) {
      fetchPromos();
      fetchCallSummaries();
      fetchPendingRequests();
      fetchBookingCounts();
      fetchAuditLog();
    }
  }, [
    shop,
    authLoaded,
    isSignedIn,
    fetchPromos,
    fetchCallSummaries,
    fetchPendingRequests,
    fetchBookingCounts,
    fetchAuditLog,
  ]);

  // Fetch initial 7d analytics & today's schedule once per shop + Clerk session
  useEffect(() => {
    if (shop && authLoaded && isSignedIn) {
      analytics.fetchSummary();
      const shopToday = getDateInTimeZone(normalizeTimeZone(shop.timezone));
      schedule.fetchSchedule(shopToday);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial workspace hydration only; interactive updates invoke changeRange/fetchSchedule directly
  }, [shop, authLoaded, isSignedIn]);

  useEffect(() => {
    if (
      Array.isArray(stylists) &&
      stylists.length > 0 &&
      authLoaded &&
      isSignedIn
    ) {
      fetchAllPinStatuses(stylists.map((s) => s.id));
    }
  }, [stylists, authLoaded, isSignedIn, fetchAllPinStatuses]);

  // CRUD State for Services
  const [showAddService, setShowAddService] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);
  const [serviceFormData, setServiceFormData] = useState({
    name: "",
    duration_minutes: 30,
    price_cents: 2500,
  });
  const [serviceLoading, setServiceLoading] = useState(false);
  const [deletingServiceId, setDeletingServiceId] = useState<number | null>(
    null
  );

  // CRUD State for Stylists
  const [showAddStylist, setShowAddStylist] = useState(false);
  const [editingStylistId, setEditingStylistId] = useState<number | null>(null);
  const [stylistFormData, setStylistFormData] = useState({
    name: "",
    work_start: "09:00",
    work_end: "17:00",
  });
  const [stylistLoading, setStylistLoading] = useState(false);
  const [deletingStylistId, setDeletingStylistId] = useState<number | null>(
    null
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const setSelectedBooking = schedule.setSelectedBooking;
  const selectedBooking = schedule.selectedBooking;
  useEffect(() => {
    if (!selectedBooking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedBooking(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedBooking, setSelectedBooking]);

  async function sendMessage(text: string) {
    if (!text.trim() || isLoading) return;

    const normalized = text.trim().toLowerCase();
    if (normalized.includes("add promotion")) {
      promos.openWizard();
      return;
    }

    const headers = await getAuthHeaders("Please sign in to send messages.");
    if (!headers) {
      return;
    }

    const userMsg: OwnerMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text: text.trim(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputValue("");
    setIsLoading(true);
    setSuggestedChips([]);

    try {
      const conversationHistory = [...messages, userMsg].map((m) => ({
        role: m.role,
        content: m.text,
      }));

      const res = await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({ messages: conversationHistory }),
      });

      if (!res.ok) {
        if (res.status === 401) {
          setAuthError("Your session has expired. Please sign in again.");
          return;
        }
        if (res.status === 403) {
          setAuthError(
            "You don't have permission to access this shop. Make sure you're the owner."
          );
          return;
        }
        throw new Error("Failed to get response");
      }

      const data: OwnerChatResponse = await res.json();

      const assistantMsg: OwnerMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        text: data.reply,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (data.suggested_chips?.length) {
        setSuggestedChips(data.suggested_chips);
      }

      if (data.data?.services) {
        setServices(unwrapServicesList(data.data.services));
      }
      if (data.data?.stylists) {
        setStylists(unwrapStylistsList(data.data.stylists));
      }

      await fetchData();
      await Promise.all([
        promos.fetchPromos(),
        serviceBookings.fetchBookingCounts(),
      ]);
    } catch (error) {
      console.error("Chat error:", error);
      const errorMsg: OwnerMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        text: "Sorry, I encountered an error. Please try again.",
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleAddService() {
    if (!serviceFormData.name.trim()) return;
    const headers = await getAuthHeaders("Please sign in to manage services.");
    if (!headers) return;
    setServiceLoading(true);
    try {
      const res = await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: `Add a new service called "${serviceFormData.name}" for ${serviceFormData.duration_minutes} minutes at $${(serviceFormData.price_cents / 100).toFixed(2)}`,
            },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.data?.services) {
          setServices(unwrapServicesList(data.data.services));
        }
        await fetchData();
        setShowAddService(false);
        setServiceFormData({
          name: "",
          duration_minutes: 30,
          price_cents: 2500,
        });
      }
    } catch (error) {
      console.error("Failed to add service:", error);
    } finally {
      setServiceLoading(false);
    }
  }

  async function handleUpdateService(serviceId: number) {
    const service = services.find((s) => s.id === serviceId);
    if (!service || !serviceFormData.name.trim()) return;
    const headers = await getAuthHeaders("Please sign in to manage services.");
    if (!headers) return;
    setServiceLoading(true);
    try {
      if (serviceFormData.price_cents !== service.price_cents) {
        await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            messages: [
              {
                role: "user",
                content: `Change the price of "${service.name}" to $${(serviceFormData.price_cents / 100).toFixed(2)}`,
              },
            ],
          }),
        });
      }
      if (serviceFormData.duration_minutes !== service.duration_minutes) {
        await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            messages: [
              {
                role: "user",
                content: `Change the duration of "${service.name}" to ${serviceFormData.duration_minutes} minutes`,
              },
            ],
          }),
        });
      }
      await fetchData();
      setEditingServiceId(null);
    } catch (error) {
      console.error("Failed to update service:", error);
    } finally {
      setServiceLoading(false);
    }
  }

  async function handleDeleteService(serviceId: number) {
    const service = services.find((s) => s.id === serviceId);
    if (!service) return;
    const headers = await getAuthHeaders("Please sign in to manage services.");
    if (!headers) return;
    setDeletingServiceId(serviceId);
    try {
      await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: `Remove the service "${service.name}"`,
            },
          ],
        }),
      });
      await fetchData();
    } catch (error) {
      console.error("Failed to delete service:", error);
    } finally {
      setDeletingServiceId(null);
    }
  }

  async function handleAddStylist() {
    if (!stylistFormData.name.trim()) return;
    const headers = await getAuthHeaders("Please sign in to manage staff.");
    if (!headers) return;
    setStylistLoading(true);
    try {
      const res = await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: `Add a new stylist named "${stylistFormData.name}" working from ${stylistFormData.work_start} to ${stylistFormData.work_end}`,
            },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.data?.stylists) {
          setStylists(unwrapStylistsList(data.data.stylists));
        }
        await fetchData();
        setShowAddStylist(false);
        setStylistFormData({ name: "", work_start: "09:00", work_end: "17:00" });
      }
    } catch (error) {
      console.error("Failed to add stylist:", error);
    } finally {
      setStylistLoading(false);
    }
  }

  async function handleUpdateStylistHours(stylistId: number) {
    const stylist = stylists.find((s) => s.id === stylistId);
    if (!stylist) return;
    const headers = await getAuthHeaders("Please sign in to manage staff.");
    if (!headers) return;
    setStylistLoading(true);
    try {
      await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: `Change ${stylist.name}'s work hours to ${stylistFormData.work_start} to ${stylistFormData.work_end}`,
            },
          ],
        }),
      });
      await fetchData();
      setEditingStylistId(null);
    } catch (error) {
      console.error("Failed to update stylist hours:", error);
    } finally {
      setStylistLoading(false);
    }
  }

  async function handleDeleteStylist(stylistId: number) {
    const stylist = stylists.find((s) => s.id === stylistId);
    if (!stylist) return;
    const headers = await getAuthHeaders("Please sign in to manage staff.");
    if (!headers) return;
    setDeletingStylistId(stylistId);
    try {
      await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: `Remove stylist "${stylist.name}"`,
            },
          ],
        }),
      });
      await fetchData();
    } catch (error) {
      console.error("Failed to delete stylist:", error);
    } finally {
      setDeletingStylistId(null);
    }
  }

  async function handleLogout() {
    await signOut();
    router.push("/onboarding");
  }

  if (shopLoading || !authLoaded || isRedirecting) {
    return (
      <main
        role="status"
        className="min-h-screen bg-[#090d16] flex items-center justify-center"
      >
        <div className="text-center">
          <Loader2
            className="w-9 h-9 text-indigo-400 animate-spin mx-auto mb-3"
            aria-hidden="true"
          />
          <p className="text-sm text-slate-300">
            {isRedirecting
              ? "Redirecting to cab dashboard..."
              : "Loading shop..."}
          </p>
        </div>
      </main>
    );
  }

  if (authError && !shop) {
    return (
      <main className="min-h-screen bg-[#090d16] flex items-center justify-center px-4">
        <Card role="alert" className="p-8 max-w-md w-full text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 flex items-center justify-center border border-rose-500/30 mb-4">
            <AlertCircle
              className="w-7 h-7 text-rose-300"
              aria-hidden="true"
            />
          </div>
          <h2 className="text-xl font-semibold text-slate-50 mb-2">
            Shop Not Found
          </h2>
          <p className="text-sm text-slate-300 mb-6">{authError}</p>
          <div className="flex gap-3 justify-center">
            <LinkButton href="/onboarding" variant="primary" size="md">
              Create a Shop
            </LinkButton>
            <LinkButton href="/owner-landing" variant="secondary" size="md">
              Owner Portal
            </LinkButton>
          </div>
        </Card>
      </main>
    );
  }

  if (!userId) {
    const currentPath = `/s/${slug}/owner`;
    const cabSetupPath = `/s/${slug}/owner/cab/setup`;
    const loginUrl = `/sign-in?redirect_url=${encodeURIComponent(currentPath)}`;
    const signupUrl = `/sign-up?redirect_url=${encodeURIComponent(cabSetupPath)}`;

    return (
      <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
        <PortalHeader
          subtitle="Owner Access"
          rightSlot={
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => router.push(loginUrl)}
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              Login
            </Button>
          }
        />

        <main className="max-w-4xl mx-auto px-4 sm:px-6 py-16 flex-1">
          <div className="text-center mb-12 space-y-3">
            <h1 className="text-3xl sm:text-4xl font-bold text-slate-50">
              {shop?.name || "Owner Dashboard"}
            </h1>
            <p className="text-base text-slate-300 max-w-2xl mx-auto">
              Sign in with Clerk to manage bookings, schedules, services, and AI analytics for your workspace.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6 max-w-2xl mx-auto">
            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div>
                <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center mb-4">
                  <LogIn className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="text-lg font-semibold text-slate-50 mb-1.5">
                  Existing Owner
                </h2>
                <p className="text-sm text-slate-300">
                  Sign in to access your dashboard and manage your shop or cab service.
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={() => router.push(loginUrl)}
                className="w-full"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                Sign In
              </Button>
            </Card>

            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div>
                <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center mb-4">
                  <UserPlus className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="text-lg font-semibold text-slate-50 mb-1.5">
                  New to Convo?
                </h2>
                <p className="text-sm text-slate-300">
                  Create an account and configure your shop or cab service in minutes.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => router.push(signupUrl)}
                className="w-full"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Create New Cab Service
              </Button>
            </Card>
          </div>

          <div className="mt-14 grid sm:grid-cols-3 gap-5">
            {[
              {
                icon: Car,
                title: "Easy Bookings",
                desc: "Customers book 24/7 across web chat and WhatsApp",
              },
              {
                icon: BarChart3,
                title: "Real-time Analytics",
                desc: "Track revenue, bookings, and staff utilization",
              },
              {
                icon: Users,
                title: "Team Coordination",
                desc: "Manage schedules, time off, and PIN portals",
              },
            ].map((feature) => (
              <Card key={feature.title} className="text-center">
                <CardContent className="space-y-2">
                  <feature.icon
                    className="w-7 h-7 text-indigo-300 mx-auto"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-slate-50">
                    {feature.title}
                  </h3>
                  <p className="text-xs text-slate-300">{feature.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </main>
      </div>
    );
  }

  const handleSelectSection = (section: OwnerNavSection) => {
    setActiveSection(section);
    if (
      (section === "schedule" || section === "overview") &&
      schedule.stylists.length === 0
    ) {
      schedule.fetchSchedule();
    }
    if (section === "audit" && auditLog.events.length === 0 && !auditLog.loading) {
      auditLog.fetchAuditLog();
    }
  };

  const authErrorBanner = authError ? (
    <div
      role="alert"
      className="bg-rose-500/15 border-b border-rose-500/30 px-4 py-3"
    >
      <div className="flex items-center gap-3">
        <AlertCircle
          className="w-4 h-4 text-rose-300 shrink-0"
          aria-hidden="true"
        />
        <p className="text-sm text-rose-200">{authError}</p>
        <button
          type="button"
          onClick={() => setAuthError(null)}
          aria-label="Dismiss error"
          className="ml-auto p-1 hover:bg-rose-500/20 rounded cursor-pointer"
        >
          <X className="w-4 h-4 text-rose-300" aria-hidden="true" />
        </button>
      </div>
    </div>
  ) : null;

  const scheduleCard = (
    <ScheduleGrid
      date={schedule.date}
      shopTimezone={shop?.timezone}
      stylists={schedule.stylists}
      bookings={schedule.bookings}
      timeOff={schedule.timeOff}
      loading={schedule.loading}
      styleFilter={schedule.styleFilter}
      selectedBooking={schedule.selectedBooking}
      onDateChange={(newDate) => {
        schedule.changeDate(newDate);
        schedule.fetchSchedule(newDate);
      }}
      onPrevDay={() => {
        const newDate = schedule.goToPrevDay();
        schedule.fetchSchedule(newDate);
      }}
      onNextDay={() => {
        const newDate = schedule.goToNextDay();
        schedule.fetchSchedule(newDate);
      }}
      onStyleFilterChange={schedule.setStyleFilter}
      onSelectBooking={schedule.setSelectedBooking}
      onReschedule={schedule.rescheduleBooking}
      onCancel={schedule.cancelBooking}
    />
  );

  const analyticsCard = (
    <AnalyticsDashboard
      range={analytics.range}
      summary={analytics.summary}
      loading={analytics.loading}
      aiInsights={analytics.aiInsights}
      aiLoading={analytics.aiLoading}
      aiError={analytics.aiError}
      onChangeRange={analytics.changeRange}
      onFetchAiInsights={analytics.fetchAiInsights}
    />
  );

  const summaryData = analytics.summary;

  return (
    <>
      <OwnerWorkspaceShell
        shopName={shop?.name || "Dashboard"}
        shopSlug={shop?.slug || slug}
        shopTimezone={shop?.timezone}
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        counts={{
          services: services.length,
          stylists: stylists.length,
          promos: promos.promos.length,
          calls: callSummaries.summaries.length,
          pendingTimeOff: timeOffRequests.requests.length,
          auditEvents: auditLog.events.length,
        }}
        cabHref={`/s/${slug}/owner/cab`}
        employeeHref={`/employee/${slug}`}
        chatHref={`/s/${slug}/chat`}
        authActionLabel="Sign Out"
        authActionType="sign-out"
        onSignOut={handleLogout}
        todayBookingsCount={schedule.bookings.length}
        periodBookingsTotal={summaryData?.bookings_total ?? 0}
        bookingsDeltaPercent={summaryData?.bookings_delta ?? 0}
        estimatedRevenueCents={summaryData?.estimated_revenue_cents ?? 0}
        completedCount={summaryData?.completed_count ?? 0}
        noShowRate={summaryData?.no_show_rate ?? 0}
        noShowCount={summaryData?.no_show_count ?? 0}
        activeStaffCount={stylists.length}
        pendingTimeOffCount={timeOffRequests.requests.length}
        alertBanner={authErrorBanner}
        messages={messages}
        inputValue={inputValue}
        onInputChange={setInputValue}
        onSendMessage={sendMessage}
        chatLoading={isLoading}
        quickActions={quickActions}
        suggestedChips={suggestedChips}
        onChipClick={(chip) => {
          if (chip === "Add promotions") {
            promos.openWizard();
          } else {
            sendMessage(chip);
          }
        }}
        bottomRef={bottomRef}
        askContent={
          <div className="h-full min-h-[420px]">
            <AskConvo apiBase={`${API_BASE}/s/${slug}`} />
          </div>
        }
      >
        {activeSection === "overview" && (
          <div className="space-y-6">
            {scheduleCard}
            {analyticsCard}
            <CallSummariesSection
              summaries={callSummaries.summaries}
              loading={callSummaries.loading}
              expanded={callSummaries.expanded}
              shopTimezone={shop?.timezone}
              onToggleExpanded={callSummaries.toggleExpanded}
              onRefresh={callSummaries.refresh}
            />
          </div>
        )}

        {activeSection === "schedule" && scheduleCard}

        {activeSection === "analytics" && analyticsCard}

        {activeSection === "services" && (
          <Card className="p-6">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
                  <Scissors
                    className="w-4 h-4 text-indigo-300"
                    aria-hidden="true"
                  />
                  Current services
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Live view from the database.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setShowAddService(true);
                    setServiceFormData({
                      name: "",
                      duration_minutes: 30,
                      price_cents: 2500,
                    });
                  }}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={fetchData}
                  disabled={dataLoading}
                  aria-label="Refresh services and stylists"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${dataLoading ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                </Button>
              </div>
            </div>

            {showAddService && (
              <div className="mb-4 rounded-xl p-4 bg-[#182034] border border-indigo-500/35 space-y-3">
                <h3 className="text-xs font-semibold text-indigo-300">
                  Add New Service
                </h3>
                <Input
                  type="text"
                  placeholder="Service name"
                  aria-label="Service name"
                  value={serviceFormData.name}
                  onChange={(e) =>
                    setServiceFormData((prev) => ({
                      ...prev,
                      name: e.target.value,
                    }))
                  }
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    id="add-service-duration"
                    label="Duration (min)"
                    type="number"
                    value={serviceFormData.duration_minutes}
                    onChange={(e) =>
                      setServiceFormData((prev) => ({
                        ...prev,
                        duration_minutes: parseInt(e.target.value, 10) || 30,
                      }))
                    }
                  />
                  <Input
                    id="add-service-price"
                    label="Price ($)"
                    type="number"
                    step="0.01"
                    value={(serviceFormData.price_cents / 100).toFixed(2)}
                    onChange={(e) =>
                      setServiceFormData((prev) => ({
                        ...prev,
                        price_cents:
                          Math.round(parseFloat(e.target.value) * 100) || 0,
                      }))
                    }
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleAddService}
                    disabled={serviceLoading || !serviceFormData.name.trim()}
                    className="flex-1"
                  >
                    {serviceLoading ? (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Save
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowAddService(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {services.length === 0 && !dataLoading && (
                <div className="text-xs text-slate-400 text-center py-8">
                  No services configured yet.
                  <br />
                  <span className="text-indigo-300">
                    Click &quot;Add&quot; above to create one!
                  </span>
                </div>
              )}

              {dataLoading && services.length === 0 && (
                <div className="flex items-center justify-center py-8">
                  <Loader2
                    className="w-5 h-5 text-indigo-400 animate-spin"
                    aria-hidden="true"
                  />
                </div>
              )}

              {services.map((svc) => {
                const count = serviceBookings.bookingCounts[svc.id] || 0;
                const isEditing = editingServiceId === svc.id;
                const isDeleting = deletingServiceId === svc.id;

                return (
                  <div
                    key={svc.id}
                    className={`rounded-xl p-4 bg-[#182034] border transition-colors ${
                      isEditing
                        ? "border-indigo-500/50"
                        : "border-slate-700/80 hover:border-slate-600"
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <Input
                          type="text"
                          aria-label="Service name"
                          value={serviceFormData.name}
                          onChange={(e) =>
                            setServiceFormData((prev) => ({
                              ...prev,
                              name: e.target.value,
                            }))
                          }
                        />
                        <div className="grid grid-cols-2 gap-3">
                          <Input
                            id={`edit-service-duration-${svc.id}`}
                            label="Duration (min)"
                            type="number"
                            value={serviceFormData.duration_minutes}
                            onChange={(e) =>
                              setServiceFormData((prev) => ({
                                ...prev,
                                duration_minutes:
                                  parseInt(e.target.value, 10) || 30,
                              }))
                            }
                          />
                          <Input
                            id={`edit-service-price-${svc.id}`}
                            label="Price ($)"
                            type="number"
                            step="0.01"
                            value={(serviceFormData.price_cents / 100).toFixed(
                              2
                            )}
                            onChange={(e) =>
                              setServiceFormData((prev) => ({
                                ...prev,
                                price_cents:
                                  Math.round(parseFloat(e.target.value) * 100) ||
                                  0,
                              }))
                            }
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => handleUpdateService(svc.id)}
                            disabled={serviceLoading}
                            className="flex-1"
                          >
                            {serviceLoading ? (
                              <Loader2
                                className="w-3.5 h-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Save
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            )}
                            Save
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditingServiceId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-50">
                            {svc.name}
                          </p>
                          <p className="text-xs text-slate-300 flex items-center gap-2 mt-1">
                            <Clock
                              className="w-3.5 h-3.5 text-indigo-300"
                              aria-hidden="true"
                            />
                            <span>{svc.duration_minutes} min</span>
                            <span>·</span>
                            <DollarSign
                              className="w-3.5 h-3.5 text-emerald-300"
                              aria-hidden="true"
                            />
                            <span className="text-emerald-300 font-medium tabular-nums">
                              {formatMoney(svc.price_cents)}
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <ServiceBookingBadge
                            count={count}
                            onClick={() =>
                              serviceBookings.fetchServiceBookings(
                                svc.id,
                                svc.name
                              )
                            }
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setEditingServiceId(svc.id);
                              setServiceFormData({
                                name: svc.name,
                                duration_minutes: svc.duration_minutes,
                                price_cents: svc.price_cents,
                              });
                            }}
                            aria-label={`Edit ${svc.name}`}
                            className="p-1.5 rounded-lg bg-[#111726] border border-slate-700/80 text-slate-300 hover:text-indigo-300 hover:border-indigo-500/40 transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteService(svc.id)}
                            disabled={isDeleting}
                            aria-label={`Delete ${svc.name}`}
                            className="p-1.5 rounded-lg bg-[#111726] border border-slate-700/80 text-slate-300 hover:text-rose-300 hover:border-rose-500/40 transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            {isDeleting ? (
                              <Loader2
                                className="w-3.5 h-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Trash2
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {activeSection === "stylists" && (
          <Card className="p-6">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
                  <Users
                    className="w-4 h-4 text-indigo-300"
                    aria-hidden="true"
                  />
                  Current stylists
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Hours, specialties, and PIN status.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setShowAddStylist(true);
                    setStylistFormData({
                      name: "",
                      work_start: "09:00",
                      work_end: "17:00",
                    });
                  }}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={fetchData}
                  disabled={dataLoading}
                  aria-label="Refresh services and stylists"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${dataLoading ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                </Button>
              </div>
            </div>

            {showAddStylist && (
              <div className="mb-4 rounded-xl p-4 bg-[#182034] border border-indigo-500/35 space-y-3">
                <h3 className="text-xs font-semibold text-indigo-300">
                  Add New Stylist
                </h3>
                <Input
                  type="text"
                  placeholder="Stylist name"
                  aria-label="Stylist name"
                  value={stylistFormData.name}
                  onChange={(e) =>
                    setStylistFormData((prev) => ({
                      ...prev,
                      name: e.target.value,
                    }))
                  }
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    id="add-stylist-start"
                    label="Start Time"
                    type="time"
                    value={stylistFormData.work_start}
                    onChange={(e) =>
                      setStylistFormData((prev) => ({
                        ...prev,
                        work_start: e.target.value,
                      }))
                    }
                  />
                  <Input
                    id="add-stylist-end"
                    label="End Time"
                    type="time"
                    value={stylistFormData.work_end}
                    onChange={(e) =>
                      setStylistFormData((prev) => ({
                        ...prev,
                        work_end: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleAddStylist}
                    disabled={stylistLoading || !stylistFormData.name.trim()}
                    className="flex-1"
                  >
                    {stylistLoading ? (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Save
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowAddStylist(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {stylists.length === 0 && !dataLoading && (
                <div className="text-xs text-slate-400 text-center py-8">
                  No stylists configured yet.
                  <br />
                  <span className="text-indigo-300">
                    Click &quot;Add&quot; above to create one!
                  </span>
                </div>
              )}

              {dataLoading && stylists.length === 0 && (
                <div className="flex items-center justify-center py-8">
                  <Loader2
                    className="w-5 h-5 text-indigo-400 animate-spin"
                    aria-hidden="true"
                  />
                </div>
              )}

              {stylists.map((stylist) => {
                const isEditing = editingStylistId === stylist.id;
                const isDeleting = deletingStylistId === stylist.id;

                return (
                  <div
                    key={stylist.id}
                    className={`rounded-xl p-4 bg-[#182034] border transition-colors ${
                      isEditing
                        ? "border-indigo-500/50"
                        : "border-slate-700/80 hover:border-slate-600"
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="text-sm font-semibold text-slate-50">
                          {stylist.name}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <Input
                            id={`edit-stylist-start-${stylist.id}`}
                            label="Start Time"
                            type="time"
                            value={stylistFormData.work_start}
                            onChange={(e) =>
                              setStylistFormData((prev) => ({
                                ...prev,
                                work_start: e.target.value,
                              }))
                            }
                          />
                          <Input
                            id={`edit-stylist-end-${stylist.id}`}
                            label="End Time"
                            type="time"
                            value={stylistFormData.work_end}
                            onChange={(e) =>
                              setStylistFormData((prev) => ({
                                ...prev,
                                work_end: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => handleUpdateStylistHours(stylist.id)}
                            disabled={stylistLoading}
                            className="flex-1"
                          >
                            {stylistLoading ? (
                              <Loader2
                                className="w-3.5 h-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Save
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            )}
                            Save
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditingStylistId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-50">
                              {stylist.name}
                            </p>
                            <p className="text-xs text-slate-300 flex items-center gap-1.5 mt-1 tabular-nums">
                              <Clock
                                className="w-3.5 h-3.5 text-indigo-300"
                                aria-hidden="true"
                              />
                              {stylist.work_start}–{stylist.work_end}
                            </p>
                            <p className="text-xs text-slate-400 mt-1">
                              {(stylist.specialties ?? []).length > 0
                                ? (stylist.specialties ?? []).join(", ")
                                : "No specialties"}
                            </p>
                          </div>

                          <div className="flex flex-col items-end gap-2">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStylistId(stylist.id);
                                  setStylistFormData({
                                    name: stylist.name,
                                    work_start: stylist.work_start,
                                    work_end: stylist.work_end,
                                  });
                                }}
                                aria-label={`Edit ${stylist.name} hours`}
                                className="p-1.5 rounded-lg bg-[#111726] border border-slate-700/80 text-slate-300 hover:text-indigo-300 transition-colors cursor-pointer"
                              >
                                <Edit2
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStylist(stylist.id)}
                                disabled={isDeleting}
                                aria-label={`Delete ${stylist.name}`}
                                className="p-1.5 rounded-lg bg-[#111726] border border-slate-700/80 text-slate-300 hover:text-rose-300 transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {isDeleting ? (
                                  <Loader2
                                    className="w-3.5 h-3.5 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Trash2
                                    className="w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            </div>
                            <PinStatusButton
                              stylistId={stylist.id}
                              stylistName={stylist.name}
                              pinStatus={pinManagement.pinStatuses[stylist.id]}
                              onOpenModal={pinManagement.openModal}
                            />
                            <button
                              type="button"
                              aria-expanded={
                                stylistTimeOff.openStylistId === stylist.id
                              }
                              onClick={() =>
                                stylistTimeOff.toggleStylistTimeOff(stylist.id)
                              }
                              className="text-xs px-2.5 py-1 rounded-full bg-[#111726] border border-slate-700/80 text-slate-300 hover:text-slate-50 transition-colors cursor-pointer"
                            >
                              {stylist.time_off_count}{" "}
                              {stylist.time_off_count === 1 ? "day" : "days"}{" "}
                              off
                            </button>
                          </div>
                        </div>

                        {stylistTimeOff.openStylistId === stylist.id && (
                          <div className="mt-3 rounded-xl px-3.5 py-2.5 text-xs text-slate-300 bg-[#111726] border border-slate-800/90">
                            {stylistTimeOff.loading &&
                              !stylistTimeOff.timeOffEntries[stylist.id] && (
                                <div className="flex items-center gap-2">
                                  <div
                                    className="spinner w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Loading time off...</span>
                                </div>
                              )}
                            {!stylistTimeOff.loading &&
                              (stylistTimeOff.timeOffEntries[stylist.id]
                                ?.length ?? 0) === 0 && (
                                <div className="text-slate-400">
                                  No time off logged.
                                </div>
                              )}
                            {stylistTimeOff.timeOffEntries[stylist.id]?.length ? (
                              <div className="space-y-2">
                                {summarizeTimeOff(
                                  stylistTimeOff.timeOffEntries[stylist.id] ??
                                    []
                                ).map((entry) => (
                                  <div
                                    key={`${stylist.id}-${entry.date}`}
                                    className="flex items-start justify-between gap-3"
                                  >
                                    <div>
                                      <div className="text-xs font-semibold text-slate-50">
                                        {formatDateLabel(entry.date)}
                                      </div>
                                      <div className="text-xs text-slate-400">
                                        {entry.blocks
                                          .map(
                                            (block) =>
                                              `${formatTimeLabel(
                                                minutesToTimeValue(block.start)
                                              )}–${formatTimeLabel(
                                                minutesToTimeValue(block.end)
                                              )}`
                                          )
                                          .join(", ")}
                                      </div>
                                    </div>
                                    <div className="text-xs font-semibold text-indigo-300">
                                      {formatDuration(entry.totalMinutes)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {activeSection === "promos" && (
          <PromosTab
            promos={promos.promos}
            services={services as unknown as OwnerService[]}
            actionOpenId={promos.actionOpenId}
            actionLoading={promos.actionLoading}
            onOpenWizard={promos.openWizard}
            onToggleActive={promos.togglePromoActive}
            onRemove={promos.removePromo}
            onSetActionOpenId={promos.setActionOpenId}
          />
        )}

        {activeSection === "calls" && (
          <CallSummariesSection
            summaries={callSummaries.summaries}
            loading={callSummaries.loading}
            expanded={true}
            shopTimezone={shop?.timezone}
            onToggleExpanded={callSummaries.toggleExpanded}
            onRefresh={callSummaries.refresh}
          />
        )}

        {activeSection === "customers" && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <CustomerLookupCard
                identity={customerLookup.identity}
                loading={customerLookup.loading}
                error={customerLookup.error}
                profile={customerLookup.profile}
                shopTimezone={shop?.timezone}
                onIdentityChange={customerLookup.setIdentity}
                onSearch={customerLookup.lookupCustomer}
              />

              <TimeOffApprovalCard
                requests={timeOffRequests.requests}
                stylists={stylists as unknown as OwnerStylist[]}
                loading={timeOffRequests.loading}
                reviewLoading={timeOffRequests.reviewLoading}
                onRefresh={timeOffRequests.fetchPendingRequests}
                onApprove={(id) =>
                  timeOffRequests.approveRequest(id, () =>
                    schedule.fetchSchedule()
                  )
                }
                onReject={timeOffRequests.rejectRequest}
              />
            </div>

            <Card className="p-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Shop Info
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block">Name</span>
                  <span className="text-slate-50 font-medium mt-0.5 block">
                    {shop?.name}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Slug</span>
                  <span className="text-indigo-300 font-mono mt-0.5 block">
                    {shop?.slug}
                  </span>
                </div>
                {shop?.phone && (
                  <div>
                    <span className="text-slate-400 block">Phone</span>
                    <span className="text-slate-50 font-medium mt-0.5 block">
                      {shop.phone}
                    </span>
                  </div>
                )}
                {shop?.timezone && (
                  <div>
                    <span className="text-slate-400 block">Timezone</span>
                    <span className="text-slate-50 font-medium mt-0.5 block">
                      {shop.timezone.replace("_", " ")}
                    </span>
                  </div>
                )}
                {shop?.category && (
                  <div>
                    <span className="text-slate-400 block">Category</span>
                    <span className="text-slate-50 font-medium capitalize mt-0.5 block">
                      {shop.category}
                    </span>
                  </div>
                )}
              </div>
            </Card>
          </div>
        )}

        {activeSection === "audit" && (
          <AuditLogPanel
            events={auditLog.events}
            loading={auditLog.loading}
            error={auditLog.error}
            shopTimezone={shop?.timezone}
            onRefresh={() => auditLog.fetchAuditLog()}
          />
        )}
      </OwnerWorkspaceShell>

      <PinManagementModal
        open={pinManagement.modalOpen}
        stylistId={pinManagement.selectedStylistId}
        stylistName={pinManagement.selectedStylistName}
        pinValue={pinManagement.pinValue}
        loading={pinManagement.loading}
        pinStatus={
          pinManagement.selectedStylistId
            ? pinManagement.pinStatuses[pinManagement.selectedStylistId]
            : undefined
        }
        onClose={pinManagement.closeModal}
        onSetPin={pinManagement.setPin}
        onRemovePin={pinManagement.removePin}
        onPinValueChange={pinManagement.setPinValue}
      />

      <ServiceBookingsModal
        open={serviceBookings.modalOpen}
        serviceName={serviceBookings.selectedServiceName}
        bookings={serviceBookings.selectedBookings}
        loading={serviceBookings.loading}
        shopTimezone={shop?.timezone}
        onClose={serviceBookings.closeModal}
      />

      {schedule.selectedBooking && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="owner-booking-modal-title"
            className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-md w-full relative"
          >
            <button
              type="button"
              onClick={() => schedule.setSelectedBooking(null)}
              aria-label="Close booking details dialog"
              className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="mb-4 pr-8">
              <h3
                id="owner-booking-modal-title"
                className="text-lg font-semibold text-slate-50"
              >
                Booking details
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {schedule.selectedBooking.secondary_service_name
                  ? `${schedule.selectedBooking.service_name} + ${schedule.selectedBooking.secondary_service_name}`
                  : schedule.selectedBooking.service_name}{" "}
                · {schedule.selectedBooking.customer_name || "Guest"}
              </p>
            </div>
            {schedule.selectedBooking.preferred_style_text && (
              <p className="text-sm text-slate-200 whitespace-pre-wrap mb-4">
                {schedule.selectedBooking.preferred_style_text}
              </p>
            )}
            {schedule.selectedBooking.preferred_style_image_url && (
              <div className="rounded-xl overflow-hidden border border-slate-800/90 bg-[#090d16]">
                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic customer style reference URL */}
                <img
                  src={schedule.selectedBooking.preferred_style_image_url}
                  alt="Preferred style"
                  className="w-full max-h-64 object-cover"
                />
              </div>
            )}
            {!schedule.selectedBooking.preferred_style_text &&
              !schedule.selectedBooking.preferred_style_image_url && (
                <p className="text-sm text-slate-400">
                  No preferred style saved for this booking.
                </p>
              )}
          </div>
        </div>
      )}

      <PromoWizard
        open={promos.wizardOpen}
        step={promos.wizardStep}
        error={promos.wizardError}
        saving={promos.saving}
        draft={promos.draft}
        services={services as unknown as OwnerService[]}
        onClose={promos.closeWizard}
        onNext={promos.nextStep}
        onBack={promos.prevStep}
        onCreate={promos.createPromo}
        onUpdateDraft={promos.updateDraft}
      />
    </>
  );
}
