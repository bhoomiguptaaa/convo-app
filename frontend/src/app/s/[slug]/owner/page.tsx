"use client";

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import {
  Send,
  Sparkles,
  Calendar,
  Clock,
  Users,
  Scissors,
  Tag,
  Store,
  X,
  Plus,
  AlertCircle,
  DollarSign,
  BarChart3,
  HelpCircle,
  LogOut,
  RefreshCw,
  Loader2,
  Edit2,
  Trash2,
  Check,
  Save,
  Car,
  LogIn,
  UserPlus,
} from "lucide-react";
import {
  getApiBase,
  getShopBySlug,
  getShopInfo,
  getServices,
  getStylists,
  getErrorMessage,
  isApiError,
  type Shop,
  type Service,
  type Stylist,
} from "@/lib/api";

// Extracted shared components and hooks
import {
  useOwnerPromos,
  useOwnerAnalytics,
  useOwnerSchedule,
  useOwnerPinManagement,
  useOwnerCustomerLookup,
  useOwnerCallSummaries,
  useOwnerTimeOffRequests,
  useOwnerServiceBookings,
  useOwnerStylistTimeOff,
} from "@/hooks";
import {
  PromoWizard,
  PromosTab,
  AnalyticsDashboard,
  ScheduleGrid,
  PinManagementModal,
  PinStatusButton,
  CustomerLookupCard,
  CallSummariesSection,
  TimeOffApprovalCard,
  ServiceBookingsModal,
  ServiceBookingBadge,
} from "@/components/owner";
import AskConvo from "@/components/AskConvo";
import type { OwnerService, OwnerStylist } from "@/lib/owner-types";
import {
  formatMoney,
  formatTimeLabel,
  formatDateLabel,
  formatDuration,
  minutesToTimeValue,
  summarizeTimeOff,
} from "@/lib/owner-utils";

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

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

type RightView = "services" | "stylists" | "promos" | "analytics" | "schedule" | "ask";

function unwrapServicesList(raw: unknown): Service[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && "services" in raw && Array.isArray((raw as { services?: unknown[] }).services)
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
    : raw && typeof raw === "object" && "stylists" in raw && Array.isArray((raw as { stylists?: unknown[] }).stylists)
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

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export default function ShopOwnerDashboard() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const API_BASE = getApiBase();

  // Clerk Auth - primary auth source
  const { isLoaded: authLoaded, isSignedIn, userId: clerkUserId, getToken, signOut } = useAuth();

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

  // View State
  const [rightView, setRightView] = useState<RightView>("services");

  // Note: Cab shop redirect now happens in loadShop() using server-authoritative /info endpoint
  // The isRedirecting flag prevents double redirects

  // Only run salon hooks if NOT a cab shop (shop will be null if redirected)
  const isCabShop = shop?.category === "cab";
  const shouldLoadSalonData = !isCabShop && !isRedirecting && shop !== null;

  // Integrated hooks for all features (only for salon/service shops)
  const promos = useOwnerPromos(shouldLoadSalonData ? slug : undefined);
  const analytics = useOwnerAnalytics(shouldLoadSalonData ? slug : undefined);
  const schedule = useOwnerSchedule(shouldLoadSalonData ? slug : undefined, shop?.timezone);
  const pinManagement = useOwnerPinManagement(shouldLoadSalonData ? slug : undefined);
  const customerLookup = useOwnerCustomerLookup(shouldLoadSalonData ? slug : undefined);
  const callSummaries = useOwnerCallSummaries(shouldLoadSalonData ? slug : undefined);
  const timeOffRequests = useOwnerTimeOffRequests(shouldLoadSalonData ? slug : undefined);
  const serviceBookings = useOwnerServiceBookings(shouldLoadSalonData ? slug : undefined);
  const stylistTimeOff = useOwnerStylistTimeOff(shouldLoadSalonData ? slug : undefined, shop?.timezone);

  // Quick actions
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

  // ──────────────────────────────────────────────────────────
  // Auth Header Helper
  // ──────────────────────────────────────────────────────────

  const getAuthHeaders = useCallback(async (missingAuthMessage: string): Promise<Record<string, string> | null> => {
    const token = isSignedIn ? await getToken() : null;
    if (!token) {
      setAuthError(missingAuthMessage);
      return null;
    }
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
  }, [getToken, isSignedIn]);

  useEffect(() => {
    async function loadShop() {
      setShopLoading(true);
      setAuthError(null);

      try {
        // First, get shop info with routing hints from server
        // This is the SERVER-AUTHORITATIVE source for routing decisions
        const shopInfo = await getShopInfo(slug);
        
        // If server says this is a cab service, redirect immediately
        // Don't wait to load full shop data - trust the server
        if (shopInfo.is_cab_service) {
          if (!isRedirecting) {
            setIsRedirecting(true);
            console.log(`[Owner Dashboard] Server indicates cab service, redirecting to ${shopInfo.owner_dashboard_path}`);
            router.replace(shopInfo.owner_dashboard_path);
          }
          // Keep shopLoading true and don't execute finally block
          return; // Don't continue loading salon data
        }
        
        // For non-cab shops, get the full shop data for the dashboard
        const shopData = await getShopBySlug(slug);
        setShop(shopData);
        setShopLoading(false);
      } catch (err) {
        console.error("Failed to load shop:", err);
        if (isApiError(err) && err.status === 404) {
          setAuthError(`Shop "${slug}" not found. It may have been deleted or the URL is incorrect.`);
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

  // ──────────────────────────────────────────────────────────
  // Data Fetching
  // ──────────────────────────────────────────────────────────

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
    }
  }, [
    shop,
    authLoaded,
    isSignedIn,
    fetchPromos,
    fetchCallSummaries,
    fetchPendingRequests,
    fetchBookingCounts,
  ]);

  // Fetch initial analytics summary once per shop and Clerk session (range changes call changeRange directly)
  useEffect(() => {
    if (shop && authLoaded && isSignedIn) {
      analytics.fetchSummary();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial 7d load only; range updates invoke analytics.changeRange directly
  }, [shop, authLoaded, isSignedIn]);

  // Fetch PIN statuses when stylists and Clerk session are ready
  useEffect(() => {
    if (Array.isArray(stylists) && stylists.length > 0 && authLoaded && isSignedIn) {
      fetchAllPinStatuses(stylists.map((s) => s.id));
    }
  }, [stylists, authLoaded, isSignedIn, fetchAllPinStatuses]);

  // ──────────────────────────────────────────────────────────
  // CRUD State for Services
  // ──────────────────────────────────────────────────────────
  const [showAddService, setShowAddService] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);
  const [serviceFormData, setServiceFormData] = useState({
    name: "",
    duration_minutes: 30,
    price_cents: 2500,
  });
  const [serviceLoading, setServiceLoading] = useState(false);
  const [deletingServiceId, setDeletingServiceId] = useState<number | null>(null);

  // ──────────────────────────────────────────────────────────
  // CRUD State for Stylists
  // ──────────────────────────────────────────────────────────
  const [showAddStylist, setShowAddStylist] = useState(false);
  const [editingStylistId, setEditingStylistId] = useState<number | null>(null);
  const [stylistFormData, setStylistFormData] = useState({
    name: "",
    work_start: "09:00",
    work_end: "17:00",
  });
  const [stylistLoading, setStylistLoading] = useState(false);
  const [deletingStylistId, setDeletingStylistId] = useState<number | null>(null);

  // ──────────────────────────────────────────────────────────
  // Chat
  // ──────────────────────────────────────────────────────────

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

    // Handle special actions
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
          setAuthError("You don't have permission to access this shop. Make sure you're the owner.");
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

      // Apply any data updates from response immediately
      if (data.data?.services) {
        setServices(unwrapServicesList(data.data.services));
      }
      if (data.data?.stylists) {
        setStylists(unwrapStylistsList(data.data.stylists));
      }

      // Always refresh data after chat action to ensure sync
      console.log("[OWNER_DASHBOARD] Chat action completed, refreshing data...");
      await fetchData();
      
      // Also refresh related data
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

  // ──────────────────────────────────────────────────────────
  // Service CRUD Functions
  // ──────────────────────────────────────────────────────────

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
          messages: [{
            role: "user",
            content: `Add a new service called "${serviceFormData.name}" for ${serviceFormData.duration_minutes} minutes at $${(serviceFormData.price_cents / 100).toFixed(2)}`,
          }],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.data?.services) {
          setServices(unwrapServicesList(data.data.services));
        }
        await fetchData();
        setShowAddService(false);
        setServiceFormData({ name: "", duration_minutes: 30, price_cents: 2500 });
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
      // Update price if changed
      if (serviceFormData.price_cents !== service.price_cents) {
        await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            messages: [{
              role: "user",
              content: `Change the price of "${service.name}" to $${(serviceFormData.price_cents / 100).toFixed(2)}`,
            }],
          }),
        });
      }
      // Update duration if changed
      if (serviceFormData.duration_minutes !== service.duration_minutes) {
        await fetch(`${API_BASE}/s/${slug}/owner/chat`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            messages: [{
              role: "user",
              content: `Change the duration of "${service.name}" to ${serviceFormData.duration_minutes} minutes`,
            }],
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
          messages: [{
            role: "user",
            content: `Remove the service "${service.name}"`,
          }],
        }),
      });
      await fetchData();
    } catch (error) {
      console.error("Failed to delete service:", error);
    } finally {
      setDeletingServiceId(null);
    }
  }

  // ──────────────────────────────────────────────────────────
  // Stylist CRUD Functions
  // ──────────────────────────────────────────────────────────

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
          messages: [{
            role: "user",
            content: `Add a new stylist named "${stylistFormData.name}" working from ${stylistFormData.work_start} to ${stylistFormData.work_end}`,
          }],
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
          messages: [{
            role: "user",
            content: `Change ${stylist.name}'s work hours to ${stylistFormData.work_start} to ${stylistFormData.work_end}`,
          }],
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
          messages: [{
            role: "user",
            content: `Remove stylist "${stylist.name}"`,
          }],
        }),
      });
      await fetchData();
    } catch (error) {
      console.error("Failed to delete stylist:", error);
    } finally {
      setDeletingStylistId(null);
    }
  }

  // ──────────────────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────────────────

  async function handleLogout() {
    await signOut();
    router.push("/onboarding");
  }

  // ──────────────────────────────────────────────────────────
  // Loading State
  // ──────────────────────────────────────────────────────────

  // Show loading during shop load, Clerk auth initialization, OR when redirecting to cab dashboard
  if (shopLoading || !authLoaded || isRedirecting) {
    return (
      <main role="status" className="min-h-screen bg-[#0a0e1a] flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center"
        >
          <Loader2 className="w-10 h-10 text-[#00d4ff] animate-spin mx-auto mb-4" aria-hidden="true" />
          <p className="text-sm text-gray-400">
            {isRedirecting ? "Redirecting to cab dashboard..." : "Loading shop..."}
          </p>
        </motion.div>
      </main>
    );
  }

  // ──────────────────────────────────────────────────────────
  // Error State
  // ──────────────────────────────────────────────────────────

  if (authError && !shop) {
    return (
      <main className="min-h-screen bg-[#0a0e1a] flex items-center justify-center px-4">
        <motion.div
          role="alert"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-2xl p-8 max-w-md w-full border border-white/5"
        >
          <div className="text-center">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-red-500/10 flex items-center justify-center border border-red-500/30 mb-4">
              <AlertCircle className="w-8 h-8 text-red-400" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">Shop Not Found</h2>
            <p className="text-sm text-gray-400 mb-6">{authError}</p>
            <div className="flex gap-3 justify-center">
              <button
                type="button"
                onClick={() => router.push("/onboarding")}
                className="px-4 py-2 rounded-xl btn-neon text-sm"
              >
                Create a Shop
              </button>
              <button
                type="button"
                onClick={() => router.push("/owner")}
                className="px-4 py-2 rounded-xl glass border border-white/10 text-gray-300 hover:bg-white/10 text-sm"
              >
                Go to Dashboard
              </button>
            </div>
          </div>
        </motion.div>
      </main>
    );
  }

  // ──────────────────────────────────────────────────────────
  // Public Owner Landing Page (when not signed in)
  // Shows Login button and Create Cab Service CTA
  // ──────────────────────────────────────────────────────────

  if (!userId) {
    // Build redirect URLs for auth pages
    const currentPath = `/s/${slug}/owner`;
    const cabSetupPath = `/s/${slug}/owner/cab/setup`;
    const loginUrl = `/sign-in?redirect_url=${encodeURIComponent(currentPath)}`;
    const signupUrl = `/sign-up?redirect_url=${encodeURIComponent(cabSetupPath)}`;
    
    return (
      <div className="min-h-screen bg-[#0a0e1a] text-white relative">
        {/* Background Effects */}
        <div className="fixed inset-0 overflow-hidden pointer-events-none -z-10">
          <div className="absolute w-[600px] h-[600px] rounded-full blur-[150px]" style={{ background: "rgba(0, 212, 255, 0.08)", top: "-10%", left: "-10%" }} />
          <div className="absolute w-[500px] h-[500px] rounded-full blur-[150px]" style={{ background: "rgba(168, 85, 247, 0.08)", top: "30%", right: "-5%" }} />
          <div className="absolute w-[400px] h-[400px] rounded-full blur-[150px]" style={{ background: "rgba(236, 72, 153, 0.06)", bottom: "-5%", left: "30%" }} />
        </div>

        {/* Header */}
        <header className="sticky top-0 z-50 backdrop-blur-xl bg-[#0a0e1a]/80 border-b border-white/5">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00d4ff] via-[#a855f7] to-[#ec4899] flex items-center justify-center shadow-neon">
                <Car className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white">Convo</h1>
                <p className="text-xs text-gray-500">AI-Powered Cab Services</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => router.push(loginUrl)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl btn-neon text-sm font-medium"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              Login
            </button>
          </div>
        </header>

        {/* Main Content - Public Landing */}
        <main className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mb-12"
          >
            <h1 className="text-4xl sm:text-5xl font-bold bg-gradient-to-r from-[#00d4ff] via-[#a855f7] to-[#ec4899] bg-clip-text text-transparent mb-4">
              {shop?.name || "Owner Dashboard"}
            </h1>
            <p className="text-lg text-gray-400 max-w-2xl mx-auto">
              Manage your cab service, track bookings, and grow your business with AI-powered tools.
            </p>
          </motion.div>

          {/* CTA Cards */}
          <div className="grid md:grid-cols-2 gap-6 max-w-2xl mx-auto">
            {/* Login Card */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 }}
              className="glass-card rounded-2xl p-6 border border-white/5 hover:border-[#00d4ff]/30 transition-all"
            >
              <div className="w-12 h-12 rounded-xl bg-[#00d4ff]/10 flex items-center justify-center mb-4 border border-[#00d4ff]/30">
                <LogIn className="w-6 h-6 text-[#00d4ff]" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Existing Owner?</h3>
              <p className="text-sm text-gray-400 mb-4">
                Sign in to access your dashboard and manage your cab service.
              </p>
              <button
                type="button"
                onClick={() => router.push(loginUrl)}
                className="w-full py-3 rounded-xl btn-neon text-sm font-medium flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                Sign In
              </button>
            </motion.div>

            {/* Create Cab Service Card */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 }}
              className="glass-card rounded-2xl p-6 border border-white/5 hover:border-[#a855f7]/30 transition-all"
            >
              <div className="w-12 h-12 rounded-xl bg-[#a855f7]/10 flex items-center justify-center mb-4 border border-[#a855f7]/30">
                <UserPlus className="w-6 h-6 text-[#a855f7]" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">New to Convo?</h3>
              <p className="text-sm text-gray-400 mb-4">
                Create an account and set up your cab service in minutes.
              </p>
              <button
                type="button"
                onClick={() => router.push(signupUrl)}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#ec4899] text-white text-sm font-medium flex items-center justify-center gap-2 hover:shadow-lg hover:shadow-[#a855f7]/25 transition-all"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Create New Cab Service
              </button>
            </motion.div>
          </div>

          {/* Features Section */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="mt-16"
          >
            <h2 className="text-2xl font-bold text-white text-center mb-8">
              Why Choose Convo?
            </h2>
            <div className="grid sm:grid-cols-3 gap-6">
              {[
                { icon: Car, title: "Easy Bookings", desc: "Customers can book rides 24/7 via web or WhatsApp" },
                { icon: BarChart3, title: "Real-time Analytics", desc: "Track revenue, bookings, and driver performance" },
                { icon: Users, title: "Driver Management", desc: "Assign drivers and manage your fleet effortlessly" },
              ].map((feature, i) => (
                <div key={i} className="glass p-4 rounded-xl border border-white/5 text-center">
                  <feature.icon className="w-8 h-8 text-[#00d4ff] mx-auto mb-3" />
                  <h3 className="font-semibold text-white mb-1">{feature.title}</h3>
                  <p className="text-xs text-gray-400">{feature.desc}</p>
                </div>
              ))}
            </div>
          </motion.div>
        </main>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────
  // Main Dashboard
  // ──────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[#0a0e1a] text-white relative">
      {/* Background Effects */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none -z-10">
        <motion.div
          className="absolute w-[600px] h-[600px] rounded-full blur-[150px]"
          style={{ background: "rgba(0, 212, 255, 0.08)", top: "-10%", left: "-10%" }}
          animate={{ x: [0, 100, 50, 0], y: [0, -50, 30, 0] }}
          transition={{ duration: 25, repeat: Infinity, ease: "linear" }}
        />
        <motion.div
          className="absolute w-[500px] h-[500px] rounded-full blur-[150px]"
          style={{ background: "rgba(168, 85, 247, 0.08)", top: "30%", right: "-5%" }}
          animate={{ x: [0, -80, 40, 0], y: [0, 60, -30, 0] }}
          transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
        />
        <motion.div
          className="absolute w-[400px] h-[400px] rounded-full blur-[150px]"
          style={{ background: "rgba(236, 72, 153, 0.06)", bottom: "-5%", left: "30%" }}
          animate={{ x: [0, 50, -30, 0], y: [0, -40, 60, 0] }}
          transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
        />
      </div>

      {/* Grid Background */}
      <div
        className="fixed inset-0 pointer-events-none -z-20 opacity-30"
        style={{
          backgroundImage:
            "linear-gradient(rgba(0, 212, 255, 0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 212, 255, 0.03) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
          maskImage: "radial-gradient(ellipse at center, black 20%, transparent 70%)",
          WebkitMaskImage: "radial-gradient(ellipse at center, black 20%, transparent 70%)",
        }}
      />

      {/* Modals */}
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

      {/* Selected Booking Modal */}
      {schedule.selectedBooking && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 overlay">
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="owner-booking-modal-title"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="glass-strong rounded-2xl shadow-neon p-6 max-w-md w-full relative border border-white/10"
          >
            <button
              type="button"
              onClick={() => schedule.setSelectedBooking(null)}
              aria-label="Close booking details dialog"
              className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="mb-4">
              <h3 id="owner-booking-modal-title" className="text-lg font-semibold text-white">Booking details</h3>
              <p className="text-xs text-gray-400">
                {schedule.selectedBooking.secondary_service_name
                  ? `${schedule.selectedBooking.service_name} + ${schedule.selectedBooking.secondary_service_name}`
                  : schedule.selectedBooking.service_name}{" "}
                · {schedule.selectedBooking.customer_name || "Guest"}
              </p>
            </div>
            {schedule.selectedBooking.preferred_style_text && (
              <p className="text-sm text-gray-300 whitespace-pre-wrap mb-4">
                {schedule.selectedBooking.preferred_style_text}
              </p>
            )}
            {schedule.selectedBooking.preferred_style_image_url && (
              <div className="rounded-xl overflow-hidden border border-white/10 bg-black/30">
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
                <p className="text-sm text-gray-500">No preferred style saved for this booking.</p>
              )}
          </motion.div>
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-50 backdrop-blur-xl bg-[#0a0e1a]/80 border-b border-white/5">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push("/owner-landing")}
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00d4ff] via-[#a855f7] to-[#ec4899] flex items-center justify-center shadow-neon hover:scale-105 transition-transform"
              title="Back to Shops"
              aria-label="Back to Shops"
            >
              <Store className="w-5 h-5 text-white" aria-hidden="true" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-white">{shop?.name || "Dashboard"}</h1>
              <p className="text-xs text-gray-500">Owner Dashboard · Multi-tenant</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push(`/s/${slug}/owner/cab`)}
              className="text-xs px-3 py-1.5 rounded-full glass border border-white/10 text-gray-400 hover:text-white hover:border-[#00d4ff]/50 transition-all flex items-center gap-1.5"
              title="Cab Services"
            >
              <Car className="w-3 h-3 text-[#00d4ff]" aria-hidden="true" />
              Cab Services
            </button>
            <button
              type="button"
              onClick={() => router.push(`/employee/${slug}`)}
              className="text-xs px-3 py-1.5 rounded-full glass border border-white/10 text-gray-400 hover:text-white hover:border-[#a855f7]/50 transition-all flex items-center gap-1.5"
              title="Employee Portal"
            >
              <Users className="w-3 h-3 text-[#a855f7]" aria-hidden="true" />
              Employee Portal
            </button>
            <span className="text-xs px-3 py-1.5 rounded-full glass border border-white/10 text-gray-400 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
              {userId}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl glass border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
              title="Log out"
              aria-label="Log out"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Auth Error Banner */}
      <AnimatePresence>
        {authError && (
          <motion.div
            role="alert"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-red-500/10 border-b border-red-500/30 px-4 py-3"
          >
            <div className="max-w-6xl mx-auto flex items-center gap-3">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" aria-hidden="true" />
              <p className="text-sm text-red-300">{authError}</p>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                aria-label="Dismiss error"
                className="ml-auto p-1 hover:bg-red-500/20 rounded"
              >
                <X className="w-4 h-4 text-red-400" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 grid lg:grid-cols-[1.2fr_0.8fr] gap-6">
        {/* Left Column - Chat Section */}
        <section className="space-y-6">
          <div className="glass-card rounded-2xl p-6 border border-white/5">
            <div
              role="log"
              aria-live="polite"
              aria-label="Owner assistant conversation"
              className="space-y-4 max-h-96 overflow-y-auto scrollbar-hide"
            >
              {messages.map((msg, index) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: index * 0.05 }}
                  className={`max-w-[80%] px-4 py-3 rounded-2xl text-sm ${
                    msg.role === "assistant"
                      ? "glass border border-white/5 text-gray-200"
                      : "bg-gradient-to-r from-[#00d4ff] to-[#a855f7] text-white ml-auto shadow-neon"
                  }`}
                >
                  {msg.text}
                </motion.div>
              ))}
              {isLoading && (
                <div role="status" className="flex items-center gap-2 text-sm text-gray-500">
                  <div className="spinner" aria-hidden="true" />
                  Thinking...
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Quick Actions */}
            <div className="mt-6">
              <p className="text-xs text-gray-500 mb-3 flex items-center gap-2">
                <Sparkles className="w-3 h-3 text-[#00d4ff]" />
                Quick actions
              </p>
              <div className="flex flex-wrap gap-2">
                {quickActions.map((action) => (
                  <motion.button
                    type="button"
                    key={action}
                    whileHover={{ scale: 1.02, y: -1 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      if (action === "Add promotions") {
                        promos.openWizard();
                      } else {
                        sendMessage(action);
                      }
                    }}
                    className="px-3 py-2 rounded-full glass border border-white/10 hover:bg-white/10 text-gray-300 hover:text-white text-xs transition-all"
                  >
                    {action}
                  </motion.button>
                ))}
              </div>
              {suggestedChips.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs text-gray-500 mb-2">Suggested</p>
                  <div className="flex flex-wrap gap-2">
                    {suggestedChips.map((chip) => (
                      <motion.button
                        type="button"
                        key={chip}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => sendMessage(chip)}
                        className="px-3 py-2 rounded-full bg-[#00d4ff]/10 text-[#00d4ff] text-xs hover:bg-[#00d4ff]/20 transition-all border border-[#00d4ff]/30"
                      >
                        {chip}
                      </motion.button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Input */}
            <div className="mt-6 flex items-center gap-2">
              <input
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") sendMessage(inputValue);
                }}
                placeholder="Type an owner command..."
                aria-label="Owner command message"
                className="flex-1 px-4 py-3 rounded-full input-glass text-sm"
              />
              <motion.button
                type="button"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => sendMessage(inputValue)}
                className="px-5 py-3 rounded-full btn-neon text-sm font-medium flex items-center gap-2"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                Send
              </motion.button>
            </div>

            {/* Call Summaries Section */}
            <CallSummariesSection
              summaries={callSummaries.summaries}
              loading={callSummaries.loading}
              expanded={callSummaries.expanded}
              shopTimezone={shop?.timezone}
              onToggleExpanded={callSummaries.toggleExpanded}
              onRefresh={callSummaries.refresh}
            />
          </div>

          {/* Time Off Approval Card */}
          <TimeOffApprovalCard
            requests={timeOffRequests.requests}
            stylists={stylists as unknown as OwnerStylist[]}
            loading={timeOffRequests.loading}
            reviewLoading={timeOffRequests.reviewLoading}
            onRefresh={timeOffRequests.fetchPendingRequests}
            onApprove={(id) => timeOffRequests.approveRequest(id, () => schedule.fetchSchedule())}
            onReject={timeOffRequests.rejectRequest}
          />
        </section>

        {/* Right Sidebar */}
        <aside className="space-y-6">
          {/* Tabs */}
          <div role="tablist" aria-label="Dashboard views" className="flex flex-wrap gap-2 p-1 glass rounded-2xl">
            <button
              type="button"
              role="tab"
              aria-selected={rightView === "services"}
              onClick={() => setRightView("services")}
              className={`flex-1 px-3 py-2 rounded-full text-xs font-medium transition-all flex items-center justify-center gap-1 ${
                rightView === "services"
                  ? "btn-neon"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Scissors className="w-3 h-3" aria-hidden="true" />
              Services
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightView === "stylists"}
              onClick={() => setRightView("stylists")}
              className={`flex-1 px-3 py-2 rounded-full text-xs font-medium transition-all flex items-center justify-center gap-1 ${
                rightView === "stylists"
                  ? "btn-neon"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Users className="w-3 h-3" aria-hidden="true" />
              Stylists
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightView === "promos"}
              onClick={() => setRightView("promos")}
              className={`flex-1 px-3 py-2 rounded-full text-xs font-medium transition-all flex items-center justify-center gap-1 ${
                rightView === "promos"
                  ? "btn-neon"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Tag className="w-3 h-3" aria-hidden="true" />
              Promos
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightView === "analytics"}
              onClick={() => setRightView("analytics")}
              className={`flex-1 px-3 py-2 rounded-full text-xs font-medium transition-all flex items-center justify-center gap-1 ${
                rightView === "analytics"
                  ? "btn-neon"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <BarChart3 className="w-3 h-3" aria-hidden="true" />
              Analytics
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightView === "schedule"}
              onClick={() => {
                setRightView("schedule");
                if (schedule.stylists.length === 0) {
                  schedule.fetchSchedule();
                }
              }}
              className={`flex-1 px-3 py-2 rounded-full text-xs font-medium transition-all flex items-center justify-center gap-1 ${
                rightView === "schedule"
                  ? "btn-neon"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Calendar className="w-3 h-3" aria-hidden="true" />
              Schedule
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightView === "ask"}
              onClick={() => setRightView("ask")}
              className={`flex-1 px-3 py-2 rounded-full text-xs font-medium transition-all flex items-center justify-center gap-1 ${
                rightView === "ask"
                  ? "btn-neon"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <HelpCircle className="w-3 h-3" aria-hidden="true" />
              Ask
            </button>
          </div>

          {/* Services View */}
          {rightView === "services" && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="glass-card rounded-2xl p-6 border border-white/5"
            >
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Scissors className="w-4 h-4 text-[#00d4ff]" />
                    Current services
                  </h2>
                  <p className="text-xs text-gray-500">Live view from the database.</p>
                </div>
                <div className="flex items-center gap-2">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      setShowAddService(true);
                      setServiceFormData({ name: "", duration_minutes: 30, price_cents: 2500 });
                    }}
                    className="p-2 rounded-lg btn-neon text-xs flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    Add
                  </motion.button>
                  <button
                    type="button"
                    onClick={fetchData}
                    disabled={dataLoading}
                    aria-label="Refresh services and stylists"
                    className="p-2 rounded-lg glass border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${dataLoading ? "animate-spin" : ""}`} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Add Service Form */}
              <AnimatePresence>
                {showAddService && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="mb-4 glass rounded-xl p-4 border border-[#00d4ff]/30"
                  >
                    <h3 className="text-xs font-semibold text-[#00d4ff] mb-3">Add New Service</h3>
                    <div className="space-y-3">
                      <input
                        type="text"
                        placeholder="Service name"
                        aria-label="Service name"
                        value={serviceFormData.name}
                        onChange={(e) => setServiceFormData((prev) => ({ ...prev, name: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="add-service-duration" className="text-[10px] text-gray-500">Duration (min)</label>
                          <input
                            id="add-service-duration"
                            type="number"
                            value={serviceFormData.duration_minutes}
                            onChange={(e) => setServiceFormData((prev) => ({ ...prev, duration_minutes: parseInt(e.target.value) || 30 }))}
                            className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor="add-service-price" className="text-[10px] text-gray-500">Price ($)</label>
                          <input
                            id="add-service-price"
                            type="number"
                            step="0.01"
                            value={(serviceFormData.price_cents / 100).toFixed(2)}
                            onChange={(e) => setServiceFormData((prev) => ({ ...prev, price_cents: Math.round(parseFloat(e.target.value) * 100) || 0 }))}
                            className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={handleAddService}
                          disabled={serviceLoading || !serviceFormData.name.trim()}
                          className="flex-1 px-3 py-2 rounded-lg btn-neon text-xs font-medium flex items-center justify-center gap-1 disabled:opacity-50"
                        >
                          {serviceLoading ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> : <Check className="w-3 h-3" aria-hidden="true" />}
                          Save
                        </motion.button>
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => setShowAddService(false)}
                          className="px-3 py-2 rounded-lg glass border border-white/10 text-xs text-gray-400 hover:text-white"
                        >
                          Cancel
                        </motion.button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="space-y-3">
                {(!services || services.length === 0) && !dataLoading && (
                  <div className="text-xs text-gray-500 text-center py-8">
                    No services configured yet.
                    <br />
                    <span className="text-[#00d4ff]">Click &quot;Add&quot; above to create one!</span>
                  </div>
                )}
                {dataLoading && (!services || services.length === 0) && (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-5 h-5 text-[#00d4ff] animate-spin" />
                  </div>
                )}
                {services && Array.isArray(services) && services.map((svc) => {
                  const count = serviceBookings.bookingCounts[svc.id] || 0;
                  const isEditing = editingServiceId === svc.id;
                  const isDeleting = deletingServiceId === svc.id;
                  
                  return (
                    <motion.div
                      key={svc.id}
                      whileHover={{ scale: isEditing ? 1 : 1.01 }}
                      className={`glass rounded-xl p-3 border transition-all ${
                        isEditing ? "border-[#00d4ff]/50" : "border-white/5 hover:border-[#00d4ff]/30"
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-3">
                          <input
                            type="text"
                            aria-label="Service name"
                            value={serviceFormData.name}
                            onChange={(e) => setServiceFormData((prev) => ({ ...prev, name: e.target.value }))}
                            className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label htmlFor={`edit-service-duration-${svc.id}`} className="text-[10px] text-gray-500">Duration (min)</label>
                              <input
                                id={`edit-service-duration-${svc.id}`}
                                type="number"
                                value={serviceFormData.duration_minutes}
                                onChange={(e) => setServiceFormData((prev) => ({ ...prev, duration_minutes: parseInt(e.target.value) || 30 }))}
                                className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                              />
                            </div>
                            <div>
                              <label htmlFor={`edit-service-price-${svc.id}`} className="text-[10px] text-gray-500">Price ($)</label>
                              <input
                                id={`edit-service-price-${svc.id}`}
                                type="number"
                                step="0.01"
                                value={(serviceFormData.price_cents / 100).toFixed(2)}
                                onChange={(e) => setServiceFormData((prev) => ({ ...prev, price_cents: Math.round(parseFloat(e.target.value) * 100) || 0 }))}
                                className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() => handleUpdateService(svc.id)}
                              disabled={serviceLoading}
                              className="flex-1 px-3 py-2 rounded-lg btn-neon text-xs font-medium flex items-center justify-center gap-1 disabled:opacity-50"
                            >
                              {serviceLoading ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> : <Save className="w-3 h-3" aria-hidden="true" />}
                              Save
                            </motion.button>
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() => setEditingServiceId(null)}
                              className="px-3 py-2 rounded-lg glass border border-white/10 text-xs text-gray-400 hover:text-white"
                            >
                              Cancel
                            </motion.button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium text-white">{svc.name}</p>
                            <p className="text-xs text-gray-500 flex items-center gap-2 mt-1">
                              <Clock className="w-3 h-3" />
                              {svc.duration_minutes} min
                              <span className="text-[#00d4ff]">·</span>
                              <DollarSign className="w-3 h-3" />
                              {formatMoney(svc.price_cents)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <ServiceBookingBadge
                              count={count}
                              onClick={() => serviceBookings.fetchServiceBookings(svc.id, svc.name)}
                            />
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              onClick={() => {
                                setEditingServiceId(svc.id);
                                setServiceFormData({
                                  name: svc.name,
                                  duration_minutes: svc.duration_minutes,
                                  price_cents: svc.price_cents,
                                });
                              }}
                              aria-label={`Edit ${svc.name}`}
                              className="p-1.5 rounded-lg glass border border-white/10 text-gray-400 hover:text-[#00d4ff] hover:border-[#00d4ff]/30 transition-all"
                            >
                              <Edit2 className="w-3 h-3" aria-hidden="true" />
                            </motion.button>
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              onClick={() => handleDeleteService(svc.id)}
                              disabled={isDeleting}
                              aria-label={`Delete ${svc.name}`}
                              className="p-1.5 rounded-lg glass border border-white/10 text-gray-400 hover:text-red-400 hover:border-red-400/30 transition-all disabled:opacity-50"
                            >
                              {isDeleting ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> : <Trash2 className="w-3 h-3" aria-hidden="true" />}
                            </motion.button>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* Stylists View */}
          {rightView === "stylists" && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="glass-card rounded-2xl p-6 border border-white/5"
            >
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#a855f7]" />
                    Current stylists
                  </h2>
                  <p className="text-xs text-gray-500">Hours, specialties, and PIN status.</p>
                </div>
                <div className="flex items-center gap-2">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      setShowAddStylist(true);
                      setStylistFormData({ name: "", work_start: "09:00", work_end: "17:00" });
                    }}
                    className="p-2 rounded-lg bg-[#a855f7] text-white text-xs flex items-center gap-1 hover:bg-[#9333ea] transition-colors"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    Add
                  </motion.button>
                  <button
                    type="button"
                    onClick={fetchData}
                    disabled={dataLoading}
                    aria-label="Refresh services and stylists"
                    className="p-2 rounded-lg glass border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${dataLoading ? "animate-spin" : ""}`} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Add Stylist Form */}
              <AnimatePresence>
                {showAddStylist && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="mb-4 glass rounded-xl p-4 border border-[#a855f7]/30"
                  >
                    <h3 className="text-xs font-semibold text-[#a855f7] mb-3">Add New Stylist</h3>
                    <div className="space-y-3">
                      <input
                        type="text"
                        placeholder="Stylist name"
                        aria-label="Stylist name"
                        value={stylistFormData.name}
                        onChange={(e) => setStylistFormData((prev) => ({ ...prev, name: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="add-stylist-start" className="text-[10px] text-gray-500">Start Time</label>
                          <input
                            id="add-stylist-start"
                            type="time"
                            value={stylistFormData.work_start}
                            onChange={(e) => setStylistFormData((prev) => ({ ...prev, work_start: e.target.value }))}
                            className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor="add-stylist-end" className="text-[10px] text-gray-500">End Time</label>
                          <input
                            id="add-stylist-end"
                            type="time"
                            value={stylistFormData.work_end}
                            onChange={(e) => setStylistFormData((prev) => ({ ...prev, work_end: e.target.value }))}
                            className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={handleAddStylist}
                          disabled={stylistLoading || !stylistFormData.name.trim()}
                          className="flex-1 px-3 py-2 rounded-lg bg-[#a855f7] text-white text-xs font-medium flex items-center justify-center gap-1 disabled:opacity-50 hover:bg-[#9333ea]"
                        >
                          {stylistLoading ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> : <Check className="w-3 h-3" aria-hidden="true" />}
                          Save
                        </motion.button>
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => setShowAddStylist(false)}
                          className="px-3 py-2 rounded-lg glass border border-white/10 text-xs text-gray-400 hover:text-white"
                        >
                          Cancel
                        </motion.button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="space-y-3">
                {(!stylists || stylists.length === 0) && !dataLoading && (
                  <div className="text-xs text-gray-500 text-center py-8">
                    No stylists configured yet.
                    <br />
                    <span className="text-[#a855f7]">Click &quot;Add&quot; above to create one!</span>
                  </div>
                )}
                {dataLoading && (!stylists || stylists.length === 0) && (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-5 h-5 text-[#a855f7] animate-spin" />
                  </div>
                )}
                {stylists && Array.isArray(stylists) && stylists.map((stylist) => {
                  const isEditing = editingStylistId === stylist.id;
                  const isDeleting = deletingStylistId === stylist.id;
                  
                  return (
                    <motion.div
                      key={stylist.id}
                      whileHover={{ scale: isEditing ? 1 : 1.01 }}
                      className={`glass rounded-xl p-3 border transition-all ${
                        isEditing ? "border-[#a855f7]/50" : "border-white/5 hover:border-[#a855f7]/30"
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-3">
                          <div className="text-sm font-medium text-white">{stylist.name}</div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label htmlFor={`edit-stylist-start-${stylist.id}`} className="text-[10px] text-gray-500">Start Time</label>
                              <input
                                id={`edit-stylist-start-${stylist.id}`}
                                type="time"
                                value={stylistFormData.work_start}
                                onChange={(e) => setStylistFormData((prev) => ({ ...prev, work_start: e.target.value }))}
                                className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                              />
                            </div>
                            <div>
                              <label htmlFor={`edit-stylist-end-${stylist.id}`} className="text-[10px] text-gray-500">End Time</label>
                              <input
                                id={`edit-stylist-end-${stylist.id}`}
                                type="time"
                                value={stylistFormData.work_end}
                                onChange={(e) => setStylistFormData((prev) => ({ ...prev, work_end: e.target.value }))}
                                className="w-full px-3 py-2 rounded-lg input-glass text-sm"
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() => handleUpdateStylistHours(stylist.id)}
                              disabled={stylistLoading}
                              className="flex-1 px-3 py-2 rounded-lg bg-[#a855f7] text-white text-xs font-medium flex items-center justify-center gap-1 disabled:opacity-50 hover:bg-[#9333ea]"
                            >
                              {stylistLoading ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> : <Save className="w-3 h-3" aria-hidden="true" />}
                              Save
                            </motion.button>
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() => setEditingStylistId(null)}
                              className="px-3 py-2 rounded-lg glass border border-white/10 text-xs text-gray-400 hover:text-white"
                            >
                              Cancel
                            </motion.button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-medium text-white">{stylist.name}</p>
                              <p className="text-xs text-gray-500 flex items-center gap-1 mt-1">
                                <Clock className="w-3 h-3" />
                                {stylist.work_start}–{stylist.work_end}
                              </p>
                              <p className="text-xs text-gray-500 mt-1">
                                {(stylist.specialties ?? []).length > 0
                                  ? (stylist.specialties ?? []).join(", ")
                                  : "No specialties"}
                              </p>
                            </div>
                            <div className="flex flex-col gap-2">
                              <div className="flex items-center gap-1">
                                <motion.button
                                  type="button"
                                  whileHover={{ scale: 1.1 }}
                                  whileTap={{ scale: 0.9 }}
                                  onClick={() => {
                                    setEditingStylistId(stylist.id);
                                    setStylistFormData({
                                      name: stylist.name,
                                      work_start: stylist.work_start,
                                      work_end: stylist.work_end,
                                    });
                                  }}
                                  aria-label={`Edit ${stylist.name} hours`}
                                  className="p-1.5 rounded-lg glass border border-white/10 text-gray-400 hover:text-[#a855f7] hover:border-[#a855f7]/30 transition-all"
                                >
                                  <Edit2 className="w-3 h-3" aria-hidden="true" />
                                </motion.button>
                                <motion.button
                                  type="button"
                                  whileHover={{ scale: 1.1 }}
                                  whileTap={{ scale: 0.9 }}
                                  onClick={() => handleDeleteStylist(stylist.id)}
                                  disabled={isDeleting}
                                  aria-label={`Delete ${stylist.name}`}
                                  className="p-1.5 rounded-lg glass border border-white/10 text-gray-400 hover:text-red-400 hover:border-red-400/30 transition-all disabled:opacity-50"
                                >
                                  {isDeleting ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> : <Trash2 className="w-3 h-3" aria-hidden="true" />}
                                </motion.button>
                              </div>
                              <PinStatusButton
                                stylistId={stylist.id}
                                stylistName={stylist.name}
                                pinStatus={pinManagement.pinStatuses[stylist.id]}
                                onOpenModal={pinManagement.openModal}
                              />
                              <button
                                type="button"
                                aria-expanded={stylistTimeOff.openStylistId === stylist.id}
                                onClick={() => stylistTimeOff.toggleStylistTimeOff(stylist.id)}
                                className="text-[11px] px-2 py-1 rounded-full glass border border-white/10 text-gray-400 hover:bg-white/10 hover:text-white transition-all"
                              >
                                {stylist.time_off_count}{" "}
                                {stylist.time_off_count === 1 ? "day" : "days"} off
                              </button>
                            </div>
                          </div>
                          <AnimatePresence>
                            {stylistTimeOff.openStylistId === stylist.id && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                className="mt-3 glass rounded-xl px-3 py-2 text-xs text-gray-400 border border-white/5"
                              >
                                {stylistTimeOff.loading &&
                                  !stylistTimeOff.timeOffEntries[stylist.id] && (
                                    <div className="flex items-center gap-2">
                                      <div className="spinner w-3 h-3" />
                                      Loading time off...
                                    </div>
                                  )}
                                {!stylistTimeOff.loading &&
                                  (stylistTimeOff.timeOffEntries[stylist.id]?.length ?? 0) === 0 && (
                                    <div className="text-gray-500">No time off logged.</div>
                                  )}
                                {stylistTimeOff.timeOffEntries[stylist.id]?.length ? (
                                  <div className="space-y-2">
                                    {summarizeTimeOff(stylistTimeOff.timeOffEntries[stylist.id] ?? []).map(
                                      (entry) => (
                                        <div
                                          key={`${stylist.id}-${entry.date}`}
                                          className="flex items-start justify-between gap-3"
                                        >
                                          <div>
                                            <div className="text-[11px] font-semibold text-white">
                                              {formatDateLabel(entry.date)}
                                            </div>
                                            <div className="text-[11px] text-gray-500">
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
                                          <div className="text-[11px] font-semibold text-[#00d4ff]">
                                            {formatDuration(entry.totalMinutes)}
                                          </div>
                                        </div>
                                      )
                                    )}
                                  </div>
                                ) : null}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* Promos View */}
          {rightView === "promos" && (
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

          {/* Analytics View */}
          {rightView === "analytics" && (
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
          )}

          {/* Ask Convo (RAG) View */}
          {rightView === "ask" && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="glass-card rounded-2xl border border-white/5 h-[600px] overflow-hidden"
            >
              <AskConvo apiBase={`${API_BASE}/s/${slug}`} />
            </motion.div>
          )}

          {/* Customer Lookup Card */}
          <CustomerLookupCard
            identity={customerLookup.identity}
            loading={customerLookup.loading}
            error={customerLookup.error}
            profile={customerLookup.profile}
            onIdentityChange={customerLookup.setIdentity}
            onSearch={customerLookup.lookupCustomer}
          />

          {/* Shop Info Card */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-card rounded-2xl p-4 border border-white/5"
          >
            <h3 className="text-xs font-semibold text-gray-400 mb-3">Shop Info</h3>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Name</span>
                <span className="text-white">{shop?.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Slug</span>
                <span className="text-[#00d4ff] font-mono">{shop?.slug}</span>
              </div>
              {shop?.phone && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Phone</span>
                  <span className="text-white">{shop.phone}</span>
                </div>
              )}
              {shop?.timezone && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Timezone</span>
                  <span className="text-white">{shop.timezone.replace("_", " ")}</span>
                </div>
              )}
              {shop?.category && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Category</span>
                  <span className="text-white capitalize">{shop.category}</span>
                </div>
              )}
            </div>
          </motion.div>
        </aside>
      </main>

      {/* Schedule Section - Full Width Below Main Grid */}
      {rightView === "schedule" && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-10">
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
        </section>
      )}

      {/* Promo Wizard Modal */}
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
    </div>
  );
}
