"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import {
  Send,
  X,
  Check,
  Calendar,
  Clock,
  User,
  Mail,
  DollarSign,
  Sparkles,
  MessageSquare,
  ListChecks,
  ChevronRight,
  Image as ImageIcon,
  FileText,
  Loader2,
} from "lucide-react";
import { BackendWakeupBanner } from "@/components/BackendWakeupBanner";
import {
  Badge,
  Button,
  Card,
  Input,
  LinkButton,
  PortalHeader,
  SegmentedControl,
  Textarea,
  type SegmentedOption,
} from "@/components/ui";
import {
  addDaysToDateString,
  DEFAULT_SHOP_TIMEZONE,
  formatDateInTimeZone,
  formatTimeInTimeZone,
  getDateInTimeZone,
  getHourMinuteInTimeZone,
  getTimeZoneOffsetMinutes,
  getTimeZoneShortLabel,
  normalizeTimeZone,
  toUtcIsoFromShopDateTime,
} from "@/lib/timezone";
import { buildIcsContent, downloadIcsFile } from "@/lib/ics";

type Role = "user" | "assistant" | "system";

type Message = {
  id: string;
  role: Role;
  text: string;
};

type Service = {
  id: number;
  name: string;
  duration_minutes: number;
  price_cents: number;
};

type Slot = {
  stylist_id: number;
  stylist_name: string;
  start_time: string;
  end_time: string;
};

type HoldResponse = {
  booking_id: string;
  status: "HOLD";
  hold_expires_at: string;
  discount_cents: number;
};

type BookingMode = "chat" | "track";

type Stage =
  | "WELCOME"
  | "CAPTURE_EMAIL"
  | "SELECT_SERVICE"
  | "PREFERRED_STYLE"
  | "SELECT_DATE"
  | "SELECT_SLOT"
  | "SELECT_STYLIST"
  | "HOLDING"
  | "CONFIRMING"
  | "DONE";

type AIActionParams = {
  service_id?: number | string;
  stylist_id?: number | string;
  date?: string;
  start_time?: string;
  slots?: Slot[];
  customer_name?: string;
  customer_email?: string;
  booking_id?: string;
  preferred_style_text?: string;
  preferred_style_image_url?: string;
  tentative_date?: string;
  [key: string]: unknown;
};

type AIAction = {
  type: string;
  params?: AIActionParams;
};

type ChatAPIResponse = {
  reply: string;
  action: AIAction | null;
  next_state?: string;
  chips?: string[] | null;
};

type BookingTrack = {
  booking_id: string;
  service_name: string;
  secondary_service_name?: string | null;
  stylist_name: string;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone?: string | null;
  preferred_style_text?: string | null;
  preferred_style_image_url?: string | null;
  start_time: string;
  end_time: string;
  status: string;
  created_at: string;
  service_price_cents?: number;
  secondary_service_price_cents?: number | null;
  discount_cents?: number;
  total_price_cents?: number;
};

type PromoConstraints = {
  combo_service_ids?: number[];
  perk_description?: string;
  min_spend_cents?: number;
  [key: string]: unknown;
};

type Promo = {
  id: number;
  shop_id: number;
  type: string;
  trigger_point: string;
  service_id?: number | null;
  discount_type: string;
  discount_value?: number | null;
  constraints_json?: PromoConstraints | null;
  custom_copy?: string | null;
  start_at_utc?: string | null;
  end_at_utc?: string | null;
  active: boolean;
  priority: number;
};

type PromoEligibilityResponse = {
  promo: Promo | null;
  combo_promo: Promo | null;  // Combo promo returned separately (combinable with main promo)
  reason_codes: string[];
};

type PreferredStyle = {
  text?: string | null;
  image_url?: string | null;
};

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "/api/backend";
const DEFAULT_SHOP_ID = 1;
const DEFAULT_SHOP_SLUG = "atelier-studio";

function buildApiUrl(path: string): URL {
  const fullPath = `${API_BASE}${path}`;
  if (fullPath.startsWith("http://") || fullPath.startsWith("https://")) {
    return new URL(fullPath);
  }
  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  return new URL(fullPath, origin);
}

function uid(prefix = "m") {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`;
}

function formatMoney(priceCents: number) {
  return (priceCents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
}

function formatPromoDiscount(promo: Promo) {
  if (promo.discount_type === "PERCENT") {
    return `${promo.discount_value ?? 0}% off`;
  }
  if (promo.discount_type === "FIXED") {
    const cents = promo.discount_value ?? 0;
    return (cents / 100).toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
    }) + " off";
  }
  if (promo.discount_type === "FREE_ADDON") {
    return "Complimentary add-on";
  }
  if (promo.discount_type === "BUNDLE") {
    return "Bundle perk";
  }
  return "Special offer";
}

function getPromoDiscountCents(promo: Promo, baseCents: number) {
  if (promo.discount_type === "PERCENT") {
    const percent = promo.discount_value ?? 0;
    return Math.round((baseCents * percent) / 100);
  }
  if (promo.discount_type === "FIXED") {
    return promo.discount_value ?? 0;
  }
  return 0;
}

function promoValueForCompare(promo: Promo | null, baseCents: number) {
  if (!promo) return 0;
  if (promo.discount_type === "PERCENT") {
    const percent = promo.discount_value ?? 0;
    return Math.round((baseCents * percent) / 100);
  }
  if (promo.discount_type === "FIXED") {
    return promo.discount_value ?? 0;
  }
  return 0;
}

function hasPreferredStyleData(style: PreferredStyle | null) {
  if (!style) return false;
  if (style.text && style.text.trim()) return true;
  return Boolean(style.image_url);
}

function ChatPageContent() {
  const params = useParams<{ slug?: string | string[] }>();
  const searchParams = useSearchParams();
  const slugFromParams =
    typeof params?.slug === "string"
      ? params.slug.trim()
      : Array.isArray(params?.slug) && params.slug[0]
        ? params.slug[0].trim()
        : null;
  const slugFromQuery = searchParams.get("shop")?.trim() || null;
  const explicitSlug = slugFromParams || slugFromQuery;
  const targetSlug = explicitSlug || DEFAULT_SHOP_SLUG;

  const [shopInfo, setShopInfo] = useState<{
    id: number;
    slug: string;
    name: string;
    timezone?: string;
  } | null>(null);
  const [resolvedShopSlug, setResolvedShopSlug] = useState<string | null>(explicitSlug);
  const [shopError, setShopError] = useState<string | null>(null);
  const shopTimezone = normalizeTimeZone(shopInfo?.timezone);
  const shopTzLabel = getTimeZoneShortLabel(shopTimezone);
  const getShopHeaders = useCallback(
    (extra?: Record<string, string>) => {
      const headers: Record<string, string> = { ...extra };
      const slugHeader = shopInfo?.slug ?? resolvedShopSlug;
      if (slugHeader) {
        headers["X-Shop-Slug"] = slugHeader;
      }
      return headers;
    },
    [shopInfo?.slug, resolvedShopSlug]
  );

  const [mode, setMode] = useState<BookingMode>("chat");
  const [stage, setStage] = useState<Stage>("CAPTURE_EMAIL");
  const [messages, setMessages] = useState<Message[]>([
    {
      id: uid(),
      role: "assistant",
      text: "Hi! What's your name and best email to get started?",
    },
  ]);

  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const [services, setServices] = useState<Service[]>([]);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [comboServiceId, setComboServiceId] = useState<number | null>(null);
  const [comboChoice, setComboChoice] = useState<"pending" | "accepted" | "declined" | null>(null);
  const [dateStr, setDateStr] = useState<string>(() =>
    getDateInTimeZone(DEFAULT_SHOP_TIMEZONE)
  );
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null); // Time string like "10:00 AM"

  const [hold, setHold] = useState<HoldResponse | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone] = useState("");
  
  // Dynamic chips from LLM (e.g., ["Yes", "No"] for date confirmation)
  const [suggestedChips, setSuggestedChips] = useState<string[] | null>(null);
  // Store tentative date for "Yes" confirmation
  const [tentativeDate, setTentativeDate] = useState<string | null>(null);
  const [preferredStyle, setPreferredStyle] = useState<PreferredStyle | null>(null);
  const [lastPreferredStyle, setLastPreferredStyle] = useState<PreferredStyle | null>(null);
  const [preferredStyleComplete, setPreferredStyleComplete] = useState(false);
  const [styleDraftText, setStyleDraftText] = useState("");
  const [styleDraftImageUrl, setStyleDraftImageUrl] = useState<string | null>(null);
  const [styleMode, setStyleMode] = useState<"idle" | "text" | "image">("idle");
  const [styleError, setStyleError] = useState("");
  const [styleSaving, setStyleSaving] = useState(false);
  const [styleUploading, setStyleUploading] = useState(false);
  const [pendingStyle, setPendingStyle] = useState<PreferredStyle | null>(null);
  const [awaitingStyleEmail, setAwaitingStyleEmail] = useState<"none" | "save" | "same">("none");
  const [deferredStyleSave, setDeferredStyleSave] = useState<{
    style: PreferredStyle;
    serviceId: number;
  } | null>(null);

  const [trackEmail, setTrackEmail] = useState("");
  const [trackIdentity, setTrackIdentity] = useState(""); // Can be email or phone
  const [lastTrackedIdentity, setLastTrackedIdentity] = useState("");
  const [trackResults, setTrackResults] = useState<BookingTrack[]>([]);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState("");
  const [selectedTrackBooking, setSelectedTrackBooking] = useState<BookingTrack | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<Promo | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const pendingSlotRef = useRef<Slot | null>(null); // Store slot while waiting for email
  const pendingDateRef = useRef<string | null>(null);
  const shownPromosRef = useRef<Set<number>>(new Set());
  const styleFileInputRef = useRef<HTMLInputElement | null>(null);

  const promoSessionId = useMemo(() => {
    if (typeof window === "undefined") return "";
    const key = "promo_session_id";
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const newId = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : uid("promo");
    window.sessionStorage.setItem(key, newId);
    return newId;
  }, []);

  const tzOffset = useMemo(
    () => getTimeZoneOffsetMinutes(shopTimezone, dateStr),
    [shopTimezone, dateStr]
  );

  const formatTime = useCallback(
    (iso: string) => formatTimeInTimeZone(iso, shopTimezone),
    [shopTimezone]
  );

  const formatDateLabel = useCallback(
    (value: string) => formatDateInTimeZone(value, shopTimezone),
    [shopTimezone]
  );

  const comboServiceIds =
    appliedPromo?.type === "SERVICE_COMBO_PROMO" &&
    Array.isArray(appliedPromo.constraints_json?.combo_service_ids)
      ? (appliedPromo.constraints_json?.combo_service_ids as number[])
      : [];
  const comboOtherServiceId =
    selectedService && comboServiceIds.length === 2
      ? comboServiceIds.find((id) => id !== selectedService.id) ?? null
      : null;
  const comboOtherService = comboOtherServiceId
    ? services.find((svc) => svc.id === comboOtherServiceId)
    : null;
  const comboAccepted = comboChoice === "accepted" && comboServiceId === comboOtherServiceId;
  const combinedServiceLabel =
    selectedService && comboAccepted && comboOtherService
      ? `${selectedService.name} + ${comboOtherService.name}`
      : selectedService?.name || "";

  const stagePrompts: Record<Stage, string> = {
    WELCOME: "Welcome! What service would you like to book?",
    CAPTURE_EMAIL: "What's your name and best email to get started?",
    SELECT_SERVICE: "Please choose a service below.",
    PREFERRED_STYLE: "Do you have a preferred style for this service?",
    SELECT_DATE: "Pick a date below to see times.",
    SELECT_SLOT: "Here are a few good options. Tap one to continue.",
    SELECT_STYLIST: "Which stylist would you prefer?",
    HOLDING: "One moment while I reserve that.",
    CONFIRMING: "Tap Confirm booking to finalize.",
    DONE: "You are all set. Anything else I can help with?",
  };

  const appendAssistantMessage = (text: string) => {
    setMessages((prev) => [...prev, { id: uid(), role: "assistant", text }]);
  };

  const appendUserMessage = (text: string) => {
    setMessages((prev) => [...prev, { id: uid(), role: "user", text }]);
  };

  const resetPreferredStyleState = () => {
    setPreferredStyle(null);
    setLastPreferredStyle(null);
    setPreferredStyleComplete(false);
    setStyleDraftText("");
    setStyleDraftImageUrl(null);
    setStyleMode("idle");
    setStyleError("");
    setPendingStyle(null);
    setAwaitingStyleEmail("none");
    pendingDateRef.current = null;
  };

  const fetchLastPreferredStyle = async (email: string, serviceId: number) => {
    try {
      const url = buildApiUrl(`/customers/${encodeURIComponent(email)}/preferences`);
      url.searchParams.set("service_id", String(serviceId));
      const res = await fetch(url.toString(), { headers: getShopHeaders() });
      if (!res.ok) {
        setLastPreferredStyle(null);
        return null;
      }
      const data = await res.json();
      if (!data) {
        setLastPreferredStyle(null);
        return null;
      }
      const style = {
        text: data.preferred_style_text ?? "",
        image_url: data.preferred_style_image_url ?? null,
      };
      if (!hasPreferredStyleData(style)) {
        setLastPreferredStyle(null);
        return null;
      }
      setLastPreferredStyle(style);
      return style;
    } catch (error) {
      console.error("Failed to load preferred style:", error);
      setLastPreferredStyle(null);
      return null;
    }
  };

  const handleEmailFromChat = (text: string) => {
    const extracted = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (extracted) {
      const normalized = extracted[0].trim().toLowerCase();
      setCustomerEmail(normalized);
      setTrackEmail(normalized);
    }
  };

  const extractEmail = (text: string) => {
    const extracted = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    return extracted ? extracted[0].trim().toLowerCase() : "";
  };

  const completePreferredStyle = async (message?: string) => {
    setPreferredStyleComplete(true);
    setStyleMode("idle");
    setStyleDraftText("");
    setStyleDraftImageUrl(null);
    setStyleError("");
    if (message) {
      appendAssistantMessage(message);
    }
    if (pendingDateRef.current && selectedService) {
      const pendingDate = pendingDateRef.current;
      pendingDateRef.current = null;
      try {
        await loadSlots(selectedService, pendingDate, {
          announce: true,
          secondaryServiceId: comboAccepted ? comboOtherServiceId : null,
        });
      } catch (error) {
        console.error("Failed to load slots after preferred style:", error);
        appendAssistantMessage("I had trouble loading available times. Please pick a date below.");
        setStage("SELECT_DATE");
      }
    } else {
      setStage("SELECT_DATE");
    }
  };

  const savePreferredStyle = async (
    style: PreferredStyle,
    options?: { emailOverride?: string; serviceIdOverride?: number; announce?: boolean }
  ) => {
    const serviceId = options?.serviceIdOverride ?? selectedService?.id;
    if (!serviceId) {
      appendAssistantMessage("Please pick a service first.");
      return;
    }
    if (!hasPreferredStyleData(style)) {
      appendAssistantMessage("Share a short style note or add an image.");
      return;
    }
    const email = (options?.emailOverride || customerEmail).trim();
    const announce = options?.announce ?? true;
    if (!email) {
      setPreferredStyle(style);
      setDeferredStyleSave({ style, serviceId });
      if (stage === "PREFERRED_STYLE") {
        await completePreferredStyle(
          "Got it. I'll save this after you share your email. Pick a date below."
        );
      } else if (announce) {
        appendAssistantMessage("Got it. I'll save this after you share your email.");
      }
      return;
    }
    setStyleSaving(true);
    setStyleError("");
    try {
      const res = await fetch(`${API_BASE}/customers/${encodeURIComponent(email)}/preferences`, {
        method: "PUT",
        headers: getShopHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          service_id: serviceId,
          preferred_style_text: style.text || null,
          preferred_style_image_url: style.image_url || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.detail || "Unable to save preference");
      }
      const savedStyle = {
        text: data.preferred_style_text ?? style.text ?? "",
        image_url: data.preferred_style_image_url ?? style.image_url ?? null,
      };
      setPreferredStyle(savedStyle);
      setLastPreferredStyle(savedStyle);
      setDeferredStyleSave(null);
      if (stage === "PREFERRED_STYLE" && announce) {
        await completePreferredStyle("Got it. Pick a date below.");
      } else if (announce) {
        appendAssistantMessage("Saved your preferred style.");
      }
    } catch (error) {
      console.error("Failed to save preferred style:", error);
      const message =
        error instanceof Error ? error.message : "Couldn't save the style preference.";
      setStyleError(message);
    } finally {
      setStyleSaving(false);
      setPendingStyle(null);
      setAwaitingStyleEmail("none");
    }
  };

  const applySameAsLastTime = async (emailOverride?: string, serviceIdOverride?: number) => {
    const serviceId = serviceIdOverride ?? selectedService?.id;
    if (!serviceId) {
      appendAssistantMessage("Please pick a service first.");
      return;
    }
    const email = (emailOverride || customerEmail).trim();
    if (!email) {
      setAwaitingStyleEmail("same");
      appendAssistantMessage(
        "Tell me the email you used before so I can retrieve your preferred style."
      );
      return;
    }
    setStyleSaving(true);
    setStyleError("");
    try {
      const url = buildApiUrl(`/customers/${encodeURIComponent(email)}/preferences`);
      url.searchParams.set("service_id", String(serviceId));
      const res = await fetch(url.toString(), { headers: getShopHeaders() });
      if (!res.ok) {
        throw new Error("Unable to fetch preference");
      }
      const data = await res.json();
      if (!data) {
        appendAssistantMessage("I don't have a saved style for this service yet.");
        setLastPreferredStyle(null);
        return;
      }
      const savedStyle = {
        text: data.preferred_style_text ?? "",
        image_url: data.preferred_style_image_url ?? null,
      };
      if (!hasPreferredStyleData(savedStyle)) {
        appendAssistantMessage("I don't have a saved style for this service yet.");
        setLastPreferredStyle(null);
        return;
      }
      setPreferredStyle(savedStyle);
      setLastPreferredStyle(savedStyle);
      if (stage === "PREFERRED_STYLE") {
        await completePreferredStyle("Perfect. Pick a date below.");
      } else {
        appendAssistantMessage("Applied your last saved style.");
      }
    } catch (error) {
      console.error("Failed to fetch preferred style:", error);
      setStyleError("Couldn't load that style preference.");
    } finally {
      setStyleSaving(false);
      setAwaitingStyleEmail("none");
      setPendingStyle(null);
    }
  };

  const skipPreferredStyle = async () => {
    setPreferredStyle(null);
    if (stage === "PREFERRED_STYLE") {
      setPreferredStyleComplete(true);
    }
    setPendingStyle(null);
    setAwaitingStyleEmail("none");
    if (stage === "PREFERRED_STYLE") {
      await completePreferredStyle("No problem. Pick a date below.");
    } else {
      appendAssistantMessage("No preferred style saved.");
    }
  };

  const handleStyleImageUpload = async (file: File) => {
    setStyleUploading(true);
    setStyleError("");
    try {
      const form = new FormData();
      form.append("file", file);
      console.log('[UPLOAD] Uploading style image to:', `${API_BASE}/uploads/style-image`);
      const res = await fetch(`${API_BASE}/uploads/style-image`, {
        method: "POST",
        body: form,
      });
      console.log('[UPLOAD] Response status:', res.status, res.statusText);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const errorMsg = data?.detail || "Upload failed";
        console.error('[UPLOAD] Upload failed:', errorMsg, data);
        throw new Error(errorMsg);
      }
      if (!data?.image_url) {
        console.error('[UPLOAD] No image URL in response:', data);
        throw new Error("Upload failed - no image URL returned");
      }
      console.log('[UPLOAD] Image uploaded successfully:', data.image_url);
      setStyleDraftImageUrl(data.image_url);
      setStyleMode("image");
    } catch (error) {
      console.error('[UPLOAD] Failed to upload style image:', error);
      const message = error instanceof Error ? error.message : "Couldn't upload that image.";
      setStyleError(message);
      appendAssistantMessage(`I had trouble uploading that image: ${message}`);
    } finally {
      setStyleUploading(false);
    }
  };

  const renderPromoCopy = (promo: Promo) => {
    const comboIds = Array.isArray(promo.constraints_json?.combo_service_ids)
      ? (promo.constraints_json?.combo_service_ids as number[])
      : [];
    const comboNames =
      promo.type === "SERVICE_COMBO_PROMO" && comboIds.length === 2
        ? comboIds
            .map((id) => services.find((svc) => svc.id === id)?.name)
            .filter(Boolean)
        : [];
    const serviceName =
      comboNames.length === 2
        ? `${comboNames[0]} + ${comboNames[1]}`
        : selectedService?.name ||
          (promo.service_id ? services.find((svc) => svc.id === promo.service_id)?.name : "") ||
          "";
    const discountLabel = formatPromoDiscount(promo);
    const perkDescription =
      promo.constraints_json && typeof promo.constraints_json.perk_description === "string"
        ? promo.constraints_json.perk_description
        : "";
    const endDate = promo.end_at_utc
      ? formatDateInTimeZone(promo.end_at_utc, shopTimezone, { month: "short", day: "numeric" })
      : "";

    if (promo.custom_copy) {
      const fallbackService = serviceName || "your service";
      return promo.custom_copy
        .replace(/\{service_name\}/gi, fallbackService)
        .replace(/\{discount\}/gi, discountLabel)
        .replace(/\{end_date\}/gi, endDate)
        .replace(/\{start_date\}/gi, promo.start_at_utc
          ? formatDateInTimeZone(promo.start_at_utc, shopTimezone, { month: "short", day: "numeric" })
          : ""
        )
        .trim();
    }

    const serviceSuffix = serviceName ? ` on ${serviceName}` : "";
    const seasonalSuffix = promo.type === "SEASONAL_PROMO" && endDate ? ` Ends ${endDate}.` : "";
    const minSpend = promo.constraints_json?.min_spend_cents
      ? ` (min ${formatMoney(promo.constraints_json.min_spend_cents)})`
      : "";
    const perkSuffix = perkDescription ? ` (${perkDescription})` : "";
    return `${discountLabel}${perkSuffix}${serviceSuffix}${minSpend}.${seasonalSuffix}`
      .replace("..", ".")
      .trim();
  };

  const maybeShowPromo = async (
    triggerPoint: string,
    overrides?: { email?: string; serviceId?: number | null; bookingDate?: string; servicePriceCents?: number | null }
  ) => {
    console.log('[PROMO] maybeShowPromo called', { triggerPoint, overrides });
    try {
      const resolvedEmail = overrides?.email ?? customerEmail.trim();
      const resolvedServiceId =
        overrides?.serviceId ?? selectedService?.id ?? null;
      const resolvedBookingDate = overrides?.bookingDate ?? dateStr;
      // Resolve service price for min_spend constraint evaluation
      const resolvedServicePriceCents =
        overrides?.servicePriceCents ??
        (resolvedServiceId ? services.find((s) => s.id === resolvedServiceId)?.price_cents : null) ??
        selectedService?.price_cents ??
        null;
      const url = buildApiUrl("/promos/eligible");
      url.searchParams.set("trigger_point", triggerPoint);
      url.searchParams.set("shop_id", String(shopInfo?.id ?? DEFAULT_SHOP_ID));
      url.searchParams.set("session_id", promoSessionId);
      if (resolvedEmail) {
        url.searchParams.set("email", resolvedEmail);
      }
      if (resolvedServiceId) {
        url.searchParams.set("service_id", String(resolvedServiceId));
      }
      if (resolvedServicePriceCents != null) {
        url.searchParams.set("selected_service_price_cents", String(resolvedServicePriceCents));
      }
      if (resolvedBookingDate) {
        url.searchParams.set("booking_date", resolvedBookingDate);
      }

      console.log('[PROMO] Fetching from URL:', url.toString());
      const res = await fetch(url.toString(), { headers: getShopHeaders() });
      console.log('[PROMO] Response status:', res.status, res.statusText);
      if (!res.ok) {
        const errorText = await res.text().catch(() => 'Unknown error');
        console.error('[PROMO] Failed to fetch promo:', res.status, errorText);
        return;
      }
      const data: PromoEligibilityResponse = await res.json();
      console.log('[PROMO] Fetched promo data:', data);
      
      // Handle regular (non-combo) promo
      if (data.promo && !shownPromosRef.current.has(data.promo.id)) {
        shownPromosRef.current.add(data.promo.id);
        const baseCents =
          (selectedService?.price_cents ?? 0) +
          (comboAccepted && comboOtherService ? comboOtherService.price_cents : 0);
        const currentValue = promoValueForCompare(appliedPromo, baseCents);
        const nextValue = promoValueForCompare(data.promo, baseCents);
        const shouldReplace =
          !appliedPromo || nextValue > currentValue || data.promo.priority > (appliedPromo.priority ?? 0);
        if (shouldReplace) {
          setAppliedPromo(data.promo);
        }
        console.log('[PROMO] Appending promo message:', renderPromoCopy(data.promo));
        appendAssistantMessage(renderPromoCopy(data.promo));
      }
      
      // Handle combo promo separately (combinable with regular promo)
      if (data.combo_promo && !shownPromosRef.current.has(data.combo_promo.id)) {
        shownPromosRef.current.add(data.combo_promo.id);
        if (
          selectedService &&
          Array.isArray(data.combo_promo.constraints_json?.combo_service_ids)
        ) {
          const comboIds = data.combo_promo.constraints_json?.combo_service_ids as number[];
          const otherId = comboIds.includes(selectedService.id)
            ? comboIds.find((id) => id !== selectedService.id) ?? null
            : null;
          if (otherId) {
            // Store the combo promo for later application if user accepts
            setComboServiceId(otherId);
            setComboChoice("pending");
            // Show the combo offer message
            const otherService = services.find(s => s.id === otherId);
            const comboDiscount = data.combo_promo.discount_type === "PERCENT" 
              ? `${data.combo_promo.discount_value}% off`
              : data.combo_promo.discount_type === "FIXED"
              ? `$${(data.combo_promo.discount_value || 0) / 100} off`
              : "special discount";
            const comboMessage = otherService 
              ? `🎁 Combo offer: Add ${otherService.name} for ${comboDiscount}! Would you like to add it?`
              : renderPromoCopy(data.combo_promo);
            console.log('[PROMO] Appending combo promo message:', comboMessage);
            appendAssistantMessage(comboMessage);
          }
        }
      }
      
      if (!data.promo && !data.combo_promo) {
        if (data.reason_codes && data.reason_codes.length > 0) {
          console.log('[PROMO] No promo eligible. Reason codes:', data.reason_codes);
        }
      }
    } catch (error) {
      console.error('[PROMO] Failed to load promo:', error);
      if (error instanceof Error) {
        console.error('[PROMO] Error details:', error.message, error.stack);
      }
    }
  };

  const extractName = (text: string) => {
    const namePatterns = [
      /(?:my name is|name is|i'm|i am)\s+([A-Za-z][a-z]+)/i,
      /^([A-Za-z][a-z]+)\s+(?:and|,)/i,
      /^([A-Za-z][a-z]+)$/i,
    ];
    for (const pattern of namePatterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        const normalizedName = match[1].trim();
        return normalizedName.charAt(0).toUpperCase() + normalizedName.slice(1);
      }
    }
    return "";
  };

  function buildConversationContext() {
    return {
      stage,
      selected_service: selectedService?.name,
      selected_service_id: selectedService?.id,
      selected_date: dateStr,
      customer_name: customerName || undefined,
      customer_email: customerEmail || undefined,
      customer_phone: customerPhone || undefined,
      tentative_date: tentativeDate || undefined,
      held_slot: hold
        ? {
            booking_id: hold.booking_id,
            start_time: selectedSlot?.start_time,
            stylist_id: selectedSlot?.stylist_id,
          }
        : undefined,
      available_slots: slots.slice(0, 5).map((slot) => ({
        stylist_id: slot.stylist_id,
        start_time: slot.start_time,
        stylist_name: slot.stylist_name,
      })),
      preferred_style_text: preferredStyle?.text || undefined,
      preferred_style_image_url: preferredStyle?.image_url || undefined,
      preferred_style_complete: preferredStyleComplete,
      has_last_preferred_style: hasPreferredStyleData(lastPreferredStyle),
    };
  }

  function describeSlots(slotsToDescribe: Slot[], date: string) {
    if (!slotsToDescribe.length) {
      return `No openings on ${formatDateLabel(date)}. Try another date?`;
    }
    return `Here are a few good options for ${formatDateLabel(date)}. Tap one to continue.`;
  }

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Note: AT_CHAT_START trigger removed - promos are now shown at AFTER_EMAIL_CAPTURE 
  // (when we know if user is first-time or returning) or AFTER_SERVICE_SELECTED (for combos)
  // AFTER_HOLD_CREATED trigger also removed - promos are applied earlier now

  useEffect(() => {
    if (!selectedService || !dateStr) return;
    if (comboChoice !== "accepted" && comboChoice !== "declined") return;
    if (stage !== "SELECT_DATE" && stage !== "SELECT_SLOT") return;
    loadSlots(selectedService, dateStr, {
      announce: false,
      setStageToSlot: stage === "SELECT_SLOT",
      secondaryServiceId: comboChoice === "accepted" ? comboOtherServiceId : null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadSlots is recreated per render and keying on selectedService?.id prevents infinite slot refetches
  }, [comboChoice, comboOtherServiceId, selectedService?.id, dateStr, stage]);

  useEffect(() => {
    if (!selectedService || !customerEmail.trim()) {
      setLastPreferredStyle(null);
      return;
    }
    fetchLastPreferredStyle(customerEmail.trim(), selectedService.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally triggers only when selectedService?.id or customerEmail changes
  }, [selectedService?.id, customerEmail]);

  // Load shop context and services on mount / when shop slug changes
  useEffect(() => {
    let cancelled = false;
    async function loadShopAndServices() {
      setShopError(null);
      try {
        let activeSlug: string | null = explicitSlug;
        let resolved: { id: number; slug: string; name: string; timezone?: string } | null = null;

        const shopRes = await fetch(`${API_BASE}/shops/${encodeURIComponent(targetSlug)}`);
        if (shopRes.ok) {
          const shopData = await shopRes.json();
          resolved = {
            id: Number(shopData.id),
            slug: String(shopData.slug),
            name: String(shopData.name),
            timezone: shopData.timezone ? String(shopData.timezone) : DEFAULT_SHOP_TIMEZONE,
          };
          activeSlug = resolved.slug;
          if (!pendingDateRef.current) {
            setDateStr(getDateInTimeZone(resolved.timezone));
          }
        } else if (shopRes.status === 404 && explicitSlug) {
          if (!cancelled) {
            setShopInfo(null);
            setResolvedShopSlug(explicitSlug);
            setServices([]);
            setShopError(`Shop "${explicitSlug}" was not found.`);
          }
          return;
        }

        if (!cancelled) {
          setShopInfo(resolved);
          setResolvedShopSlug(activeSlug);
        }

        const svcHeaders: Record<string, string> = {};
        if (activeSlug) {
          svcHeaders["X-Shop-Slug"] = activeSlug;
        }
        const res = await fetch(`${API_BASE}/services`, { headers: svcHeaders });
        if (res.ok && !cancelled) {
          const data = await res.json();
          setServices(data);
        }
      } catch (e) {
        console.error("Failed to load services:", e);
      }
    }
    loadShopAndServices();
    return () => {
      cancelled = true;
    };
  }, [targetSlug, explicitSlug]);

  // Slots are loaded only when the user picks a date (guardrailed flow).

  async function loadSlots(
    service: Service,
    date: string,
    options?: { announce?: boolean; setStageToSlot?: boolean; secondaryServiceId?: number | null }
  ): Promise<Slot[]> {
    setDateStr(date);
    setSlots([]);
    setSelectedSlot(null);
    // Only set stage to SELECT_SLOT if not explicitly disabled
    if (options?.setStageToSlot !== false) {
      setStage("SELECT_SLOT");
    }
    let fetchedSlots: Slot[] = [];
    try {
    const url = buildApiUrl("/availability");
    url.searchParams.set("service_id", String(service.id));
    url.searchParams.set("date", date);
    url.searchParams.set("tz_offset_minutes", String(tzOffset));
    if (options?.secondaryServiceId) {
      url.searchParams.set("secondary_service_id", String(options.secondaryServiceId));
    }
      const res = await fetch(url.toString(), { headers: getShopHeaders() });
      if (res.ok) {
        const data = await res.json();
        fetchedSlots = data;
        setSlots(data);
        // Note: AFTER_SLOT_SHOWN trigger removed - promos handled at AFTER_EMAIL_CAPTURE and AFTER_SERVICE_SELECTED
        if (!data.length && options?.setStageToSlot !== false) {
          setStage("SELECT_DATE");
        }
        if (options?.announce) {
          appendAssistantMessage(describeSlots(data, date));
        }
      }
    } catch (e) {
      console.error("Failed to load slots:", e);
      if (options?.setStageToSlot !== false) {
        setStage("SELECT_DATE");
      }
    }
    return fetchedSlots;
  }

  async function loadSlotsByIds(
    serviceId: number | string,
    date: string,
    options?: { announce?: boolean }
  ): Promise<Slot[]> {
    const numericId = typeof serviceId === 'string' ? parseInt(serviceId, 10) : serviceId;
    const svc = services.find((s) => s.id === numericId);
    if (svc) {
      setSelectedService(svc);
      return await loadSlots(svc, date, {
        ...options,
        secondaryServiceId: comboAccepted ? comboOtherServiceId : null,
      });
    } else {
      // If service not found in loaded services, try to load slots anyway
      // by creating a temporary service object
      try {
        const url = buildApiUrl("/availability");
        url.searchParams.set("service_id", String(numericId));
        url.searchParams.set("date", date);
        url.searchParams.set("tz_offset_minutes", String(tzOffset));
        if (comboAccepted && comboOtherServiceId) {
          url.searchParams.set("secondary_service_id", String(comboOtherServiceId));
        }
        const res = await fetch(url.toString(), { headers: getShopHeaders() });
        if (res.ok) {
          const data = await res.json();
          setSlots(data);
          setDateStr(date);
          setStage(data.length ? "SELECT_SLOT" : "SELECT_DATE");
          // Note: AFTER_SLOT_SHOWN trigger removed
          if (options?.announce) {
            appendAssistantMessage(describeSlots(data, date));
          }
          return data;
        } else {
          appendAssistantMessage("I couldn't find available slots for that service. Please try again.");
        }
      } catch (e) {
        console.error("Failed to load slots:", e);
        appendAssistantMessage("I had trouble checking availability. Please try again.");
      }
    }
    return [];
  }

  async function onSelectService(svc: Service) {
    appendUserMessage(svc.name);
    setSelectedService(svc);
    setComboServiceId(null);
    setComboChoice(null);
    resetPreferredStyleState();
    await maybeShowPromo("AFTER_SERVICE_SELECTED", { serviceId: svc.id, servicePriceCents: svc.price_cents });
    setStage("PREFERRED_STYLE");
    appendAssistantMessage(`Great choice. ${stagePrompts.PREFERRED_STYLE}`);
  }

  async function onSelectDate(date: string) {
    // Show user's selection in chat
    const dateLabel = formatDateLabel(date);
    appendUserMessage(dateLabel);
    
    if (!selectedService) {
      appendAssistantMessage(stagePrompts.SELECT_SERVICE);
      return;
    }
    await loadSlots(selectedService, date, {
      announce: true,
      secondaryServiceId: comboAccepted ? comboOtherServiceId : null,
    });
  }

  // When user clicks a time slot button (time only, no stylist yet)
  function onSelectTime(timeStr: string) {
    appendUserMessage(timeStr);
    setSelectedTime(timeStr);
    // Find stylists available at this time
    const stylistsAtTime = slots.filter((s) => formatTime(s.start_time) === timeStr);
    if (stylistsAtTime.length === 1) {
      // Only one stylist available, proceed directly
      onSelectSlotWithStylist(stylistsAtTime[0]);
    } else {
      // Multiple stylists, ask user to choose
      setStage("SELECT_STYLIST");
      appendAssistantMessage(`Great! ${timeStr} works. Who would you like as your stylist?`);
    }
  }

  // When user clicks a stylist button after selecting time
  function onSelectStylist(stylistId: number, stylistName: string) {
    appendUserMessage(stylistName);
    if (!selectedTime) return;
    const slot = slots.find(
      (s) => formatTime(s.start_time) === selectedTime && s.stylist_id === stylistId
    );
    if (slot) {
      onSelectSlotWithStylist(slot);
    }
  }

  // Renamed from onSelectSlot to be clearer
  async function onSelectSlotWithStylist(slot: Slot) {
    if (!selectedService) {
      appendAssistantMessage(stagePrompts.SELECT_SERVICE);
      return;
    }
    
    // Check if we have email - if not, ask for it
    if (!customerEmail.trim()) {
      setSelectedSlot(slot);
      pendingSlotRef.current = slot; // Store in ref for immediate access
      setStage("HOLDING");
      appendAssistantMessage("I need your email address to hold the slot. What's your email?");
      return;
    }
    
    setSelectedSlot(slot);
    setStage("HOLDING");
    const { hhmm } = getHourMinuteInTimeZone(slot.start_time, shopTimezone);
    await createHoldRequest({
      serviceId: selectedService.id,
      stylistId: slot.stylist_id,
      date: dateStr,
      startTime: hhmm,
      slot,
    });
  }

  function findServiceMatch(text: string): Service | null {
    const normalized = text.toLowerCase();
    for (const svc of services) {
      const name = svc.name.toLowerCase();
      if (normalized.includes(name)) {
        return svc;
      }
      if (name.includes("men") && normalized.includes("mens haircut")) {
        return svc;
      }
      if (name.includes("women") && normalized.includes("womens haircut")) {
        return svc;
      }
      if (name.includes("beard") && normalized.includes("beard")) {
        return svc;
      }
      if (name.includes("color") && normalized.includes("color")) {
        return svc;
      }
    }
    return null;
  }

  function parseDateFromText(text: string): string | null {
    const normalized = text.toLowerCase();
    const todayInShop = getDateInTimeZone(shopTimezone);
    if (normalized.includes("today")) {
      return todayInShop;
    }
    if (normalized.includes("tomorrow")) {
      return addDaysToDateString(todayInShop, 1);
    }
    const isoMatch = normalized.match(/\b20\d{2}-\d{2}-\d{2}\b/);
    if (isoMatch) {
      return isoMatch[0];
    }

    const monthMap: Record<string, number> = {
      jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
      jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
    };
    const resolveMonthDay = (monthKey: string, day: number): string | null => {
      const month = monthMap[monthKey];
      if (!month || day < 1 || day > 31) {
        return null;
      }
      const shopYear = Number(todayInShop.slice(0, 4));
      const pad = (n: number) => String(n).padStart(2, "0");
      let formatted = `${shopYear}-${pad(month)}-${pad(day)}`;
      if (formatted < todayInShop) {
        formatted = `${shopYear + 1}-${pad(month)}-${pad(day)}`;
      }
      return formatted;
    };

    // Handle "Saturday, January 3" format
    const dayMonthMatch = normalized.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s*(\d{1,2})\b/);
    if (dayMonthMatch) {
      return resolveMonthDay(dayMonthMatch[1], parseInt(dayMonthMatch[2], 10));
    }
    const ordinalMatch = normalized.match(/\b(\d{1,2})(st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/);
    if (ordinalMatch) {
      return resolveMonthDay(ordinalMatch[3], parseInt(ordinalMatch[1], 10));
    }
    const monthFirstMatch = normalized.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s*(\d{1,2})(st|nd|rd|th)?\b/);
    if (monthFirstMatch) {
      return resolveMonthDay(monthFirstMatch[1], parseInt(monthFirstMatch[2], 10));
    }
    return null;
  }

  function parseTimeFromText(text: string): { hours: number; minutes: number } | null {
    const normalized = text.toLowerCase().replace(/\./g, "");
    if (normalized.includes("noon")) {
      return { hours: 12, minutes: 0 };
    }
    if (normalized.includes("midnight")) {
      return { hours: 0, minutes: 0 };
    }

    const ampmMatch = normalized.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
    if (ampmMatch) {
      let hours = parseInt(ampmMatch[1], 10);
      const minutes = ampmMatch[2] ? parseInt(ampmMatch[2], 10) : 0;
      const meridiem = ampmMatch[3];
      if (meridiem === "pm" && hours < 12) hours += 12;
      if (meridiem === "am" && hours === 12) hours = 0;
      return { hours, minutes };
    }

    const militaryMatch = normalized.match(/\b(\d{1,2}):(\d{2})\b/);
    if (militaryMatch) {
      const hours = parseInt(militaryMatch[1], 10);
      const minutes = parseInt(militaryMatch[2], 10);
      if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
        return { hours, minutes };
      }
    }

    return null;
  }

  function parseStylistFromText(text: string): string | null {
    const normalized = text.toLowerCase();
    // Check against actual stylist names from current slots
    for (const slot of slots) {
      if (normalized.includes(slot.stylist_name.toLowerCase())) {
        return slot.stylist_name;
      }
    }
    // Fallback common names
    if (normalized.includes("alex")) return "Alex";
    if (normalized.includes("jamie")) return "Jamie";
    return null;
  }

  function matchSlotByTime(
    slotsToMatch: Slot[],
    targetTime: { hours: number; minutes: number },
    stylistName?: string | null
  ): Slot | null {
    const timeMatches = slotsToMatch.filter((slot) => {
      const hm = getHourMinuteInTimeZone(slot.start_time, shopTimezone);
      return hm.hour === targetTime.hours && hm.minute === targetTime.minutes;
    });
    if (!timeMatches.length) return null;
    if (stylistName) {
      const normalized = stylistName.toLowerCase();
      const stylistMatch = timeMatches.find((slot) =>
        slot.stylist_name.toLowerCase().includes(normalized)
      );
      return stylistMatch || null; // Return null if stylist not found, don't default
    }
    return timeMatches[0];
  }

  // Get all slots matching a time (for stylist selection)
  function getSlotsAtTime(
    slotsToMatch: Slot[],
    targetTime: { hours: number; minutes: number }
  ): Slot[] {
    return slotsToMatch.filter((slot) => {
      const hm = getHourMinuteInTimeZone(slot.start_time, shopTimezone);
      return hm.hour === targetTime.hours && hm.minute === targetTime.minutes;
    });
  }

  // Handle time selection from chat (not button click) - follows step-by-step flow
  async function handleTimeFromChat(
    slotsToCheck: Slot[],
    parsedTime: { hours: number; minutes: number },
    parsedStylist: string | null,
    extractedEmail: string | null,
    extractedName: string | null
  ): Promise<boolean> {
    const hhmm = `${String(parsedTime.hours).padStart(2, "0")}:${String(parsedTime.minutes).padStart(2, "0")}`;
    const timeStr = formatTime(toUtcIsoFromShopDateTime(dateStr, hhmm, shopTimezone));
    setSelectedTime(timeStr);
    
    const slotsAtTime = getSlotsAtTime(slotsToCheck, parsedTime);
    if (!slotsAtTime.length) {
      appendAssistantMessage(`No availability at ${timeStr}. Please pick another time.`);
      setStage("SELECT_SLOT");
      return true;
    }

    // If user specified a stylist, try to match
    if (parsedStylist) {
      const matchedSlot = matchSlotByTime(slotsToCheck, parsedTime, parsedStylist);
      if (matchedSlot) {
        // Stylist matched, proceed to email
        return await handleStylistSelected(matchedSlot, extractedEmail, extractedName);
      } else {
        // Stylist not available at this time
        appendAssistantMessage(`${parsedStylist} isn't available at ${timeStr}. Who would you like instead?`);
        setStage("SELECT_STYLIST");
        return true;
      }
    }

    // Multiple stylists at this time? Ask user to choose
    if (slotsAtTime.length > 1) {
      const stylistNames = slotsAtTime.map(s => s.stylist_name).join(" or ");
      appendAssistantMessage(`${timeStr} works! Would you prefer ${stylistNames}?`);
      setStage("SELECT_STYLIST");
      return true;
    }

    // Only one stylist, proceed to email check
    return await handleStylistSelected(slotsAtTime[0], extractedEmail, extractedName);
  }

  // Handle when stylist is determined (either by user or auto-selected)
  async function handleStylistSelected(
    slot: Slot,
    extractedEmail: string | null,
    extractedName: string | null
  ): Promise<boolean> {
    setSelectedSlot(slot);
    pendingSlotRef.current = slot;

    const email = extractedEmail || customerEmail.trim();
    const name = extractedName || customerName.trim();

    if (!email) {
      setStage("HOLDING");
      appendAssistantMessage(`Great, ${slot.stylist_name} at ${formatTime(slot.start_time)}. What's your email to hold this slot?`);
      return true;
    }

    // Have email, proceed to hold
    if (!selectedService) {
      appendAssistantMessage("Please select a service first.");
      return true;
    }

    const { hhmm } = getHourMinuteInTimeZone(slot.start_time, shopTimezone);

    setStage("HOLDING");
    await createHoldRequest({
      serviceId: selectedService.id,
      stylistId: slot.stylist_id,
      date: dateStr,
      startTime: hhmm,
      slot,
      customerEmail: email,
      customerName: name || "Guest",
    });
    return true;
  }

  function isSimpleQuestion(text: string) {
    const normalized = text.toLowerCase();
    return (
      normalized.includes("?") ||
      normalized.includes("price") ||
      normalized.includes("cost") ||
      normalized.includes("hours") ||
      normalized.includes("open") ||
      normalized.includes("close")
    );
  }

  async function sendMessage(text: string) {
    if (!text.trim() || isLoading) return;
    const extractedEmail = extractEmail(text);
    const extractedName = extractName(text);
    if (extractedEmail) {
      setCustomerEmail(extractedEmail);
      setTrackEmail(extractedEmail);
      if (deferredStyleSave && awaitingStyleEmail === "none") {
        void savePreferredStyle(deferredStyleSave.style, {
          emailOverride: extractedEmail,
          serviceIdOverride: deferredStyleSave.serviceId,
          announce: false,
        });
      }
    }
    if (extractedName) {
      setCustomerName(extractedName);
    }

    // Clear dynamic chips when user sends a message
    setSuggestedChips(null);
    
    setInputValue("");
    const userMsg: Message = { id: uid(), role: "user", text };
    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const normalized = text.toLowerCase();
      const matchedService = findServiceMatch(text);
      const parsedDate = parseDateFromText(text);
      const parsedTime = parseTimeFromText(text);
      const parsedStylist = parseStylistFromText(text);

      if (awaitingStyleEmail !== "none" && extractedEmail) {
        if (awaitingStyleEmail === "save" && pendingStyle) {
          await savePreferredStyle(pendingStyle, { emailOverride: extractedEmail });
        } else if (awaitingStyleEmail === "same") {
          await applySameAsLastTime(extractedEmail);
        }
        setIsLoading(false);
        return;
      }

      if (stage === "CAPTURE_EMAIL") {
        if (!extractedEmail) {
          appendAssistantMessage("Please share your email to get started.");
          setIsLoading(false);
          return;
        }
        appendAssistantMessage("Thanks! What service would you like to book?");
        await maybeShowPromo("AFTER_EMAIL_CAPTURE", { 
          email: extractedEmail,
          serviceId: selectedService?.id ?? null,
          servicePriceCents: selectedService?.price_cents ?? null,
        });
        setStage("SELECT_SERVICE");
        setIsLoading(false);
        return;
      }

      if (stage === "PREFERRED_STYLE") {
        if (/^(skip|no|none|not now)\b/i.test(normalized)) {
          await skipPreferredStyle();
          setIsLoading(false);
          return;
        }

        if (/\bsame\b|same as last time|same as last|same as before|same again/i.test(normalized)) {
          await applySameAsLastTime();
          setIsLoading(false);
          return;
        }

        if (parsedDate) {
          pendingDateRef.current = parsedDate;
          appendAssistantMessage(stagePrompts.PREFERRED_STYLE);
          setIsLoading(false);
          return;
        }

        if (!isSimpleQuestion(text)) {
          await savePreferredStyle({
            text: text.trim(),
            image_url: styleDraftImageUrl ?? undefined,
          });
          setIsLoading(false);
          return;
        }
      }

      // If we're waiting for email to hold a slot and user just provided email
      const slotToHold = pendingSlotRef.current || selectedSlot;
      if (stage === "HOLDING" && extractedEmail && slotToHold && selectedService) {
        const { hhmm } = getHourMinuteInTimeZone(slotToHold.start_time, shopTimezone);
        pendingSlotRef.current = null; // Clear the ref
        await createHoldRequest({
          serviceId: selectedService.id,
          stylistId: slotToHold.stylist_id,
          date: dateStr,
          startTime: hhmm,
          slot: slotToHold,
          customerEmail: extractedEmail,
          customerName: extractedName || customerName,
        });
        setIsLoading(false);
        return;
      }

      if (matchedService && selectedService?.id !== matchedService.id) {
        setSelectedService(matchedService);
        resetPreferredStyleState();
        setStage("PREFERRED_STYLE");
        if (parsedDate) {
          setDateStr(parsedDate);
          pendingDateRef.current = parsedDate;
        }
        appendAssistantMessage(stagePrompts.PREFERRED_STYLE);
        setIsLoading(false);
        return;
      }
      if (parsedDate) {
        setDateStr(parsedDate);
      }

      const serviceForFlow = matchedService ?? selectedService;
      if (serviceForFlow && !preferredStyleComplete && stage !== "PREFERRED_STYLE") {
        if (parsedDate) {
          pendingDateRef.current = parsedDate;
        }
        setStage("PREFERRED_STYLE");
        appendAssistantMessage(stagePrompts.PREFERRED_STYLE);
        setIsLoading(false);
        return;
      }

      // Fast-path: if the user typed a clear service/date/time, advance without waiting for LLM
      if (!isSimpleQuestion(text)) {
        const dateForFlow = parsedDate ?? dateStr;

        // User provided service + date + time (e.g., "haircut 2pm Jan 1")
        if (serviceForFlow && parsedDate && parsedTime) {
          setSelectedService(serviceForFlow);
          // Don't set stage to SELECT_SLOT since we're handling time directly
          const fetchedSlots = await loadSlots(serviceForFlow, dateForFlow, { announce: false, setStageToSlot: false });
          if (!fetchedSlots.length) {
            appendAssistantMessage(describeSlots(fetchedSlots, dateForFlow));
            setStage("SELECT_DATE");
            setIsLoading(false);
            return;
          }

          // Use step-by-step flow: Time → Stylist → Email
          const handled = await handleTimeFromChat(fetchedSlots, parsedTime, parsedStylist, extractedEmail, extractedName);
          if (handled) {
            setIsLoading(false);
            return;
          }
        }

        // User in SELECT_SLOT stage and typed a time (e.g., "2 PM")
        if (stage === "SELECT_SLOT" && selectedService && parsedTime) {
          const handled = await handleTimeFromChat(slots, parsedTime, parsedStylist, extractedEmail, extractedName);
          if (handled) {
            setIsLoading(false);
            return;
          }
        }

        // User in SELECT_STYLIST stage and typed a stylist name
        if (stage === "SELECT_STYLIST" && selectedTime && parsedStylist) {
          const parsedTimeObj = parseTimeFromText(selectedTime);
          if (parsedTimeObj) {
            const matchedSlot = matchSlotByTime(slots, parsedTimeObj, parsedStylist);
            if (matchedSlot) {
              const handled = await handleStylistSelected(matchedSlot, extractedEmail, extractedName);
              if (handled) {
                setIsLoading(false);
                return;
              }
            }
          }
        }

        if (stage === "CONFIRMING" && hold?.booking_id && /confirm|yes|yep|book|finalize/.test(normalized)) {
          await confirmBooking(hold.booking_id);
          setIsLoading(false);
          return;
        }

        if ((stage === "WELCOME" || stage === "SELECT_SERVICE") && matchedService) {
          if (parsedDate) {
            await loadSlots(matchedService, parsedDate, { announce: true });
          } else {
            await onSelectService(matchedService);
          }
          setIsLoading(false);
          return;
        }

        if ((stage === "SELECT_DATE" || stage === "WELCOME" || stage === "SELECT_SERVICE") && serviceForFlow && parsedDate) {
          await loadSlots(serviceForFlow, parsedDate, { announce: true });
          setIsLoading(false);
          return;
        }
      }

      // Allow free-text parsing: service/date/time can still be parsed downstream by the AI.
      // Minimal guardrails to keep DONE loop clean.
      if (!isSimpleQuestion(text) && stage === "DONE") {
        setStage("SELECT_SERVICE");
      }

      const conversationHistory = [...messages, userMsg].map((m) => ({
        role: m.role,
        content: m.text,
      }));

      const chatSlug = shopInfo?.slug || resolvedShopSlug;
      const chatUrl = chatSlug
        ? `${API_BASE}/s/${encodeURIComponent(chatSlug)}/chat`
        : `${API_BASE}/chat`;
      const res = await fetch(chatUrl, {
        method: "POST",
        headers: getShopHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ messages: conversationHistory, context: buildConversationContext() }),
      });

      if (res.ok) {
        const data: ChatAPIResponse = await res.json();
        appendAssistantMessage(data.reply);

        // Handle dynamic chips from API
        if (data.chips && data.chips.length > 0) {
          setSuggestedChips(data.chips);
        } else {
          setSuggestedChips(null);
        }

        // Capture email if the bot repeats it back in its reply.
        handleEmailFromChat(data.reply);

        if (data.action) {
          await handleAIAction(data.action);
        }
      } else {
        throw new Error("API error");
      }
    } catch {
      setSuggestedChips(null);
      setMessages((prev) => [
        ...prev,
        {
          id: uid(),
          role: "assistant",
          text: "I apologize, but I'm having trouble connecting. Please try again or use Quick Book for instant scheduling.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleAIAction(action: AIAction) {
    const params = action.params || {};

    switch (action.type) {
      case "show_services": {
        resetPreferredStyleState();
        setStage("SELECT_SERVICE");
        appendAssistantMessage(stagePrompts.SELECT_SERVICE);
        break;
      }
      case "select_service": {
        const serviceId = params.service_id;
        if (serviceId) {
          const numericId = typeof serviceId === 'string' ? parseInt(serviceId, 10) : serviceId;
          const svc = services.find((s) => s.id === numericId);
          if (svc) {
            setSelectedService(svc);
            resetPreferredStyleState();
            setStage("PREFERRED_STYLE");
          }
        }
        break;
      }
      case "select_date": {
        if (params.date) {
          setDateStr(params.date as string);
          if (selectedService) {
            await loadSlots(selectedService, params.date as string);
          }
        }
        break;
      }
      case "fetch_availability": {
        const serviceId = params.service_id ?? selectedService?.id;
        const date = (params.date as string) ?? dateStr;
        if (serviceId && date) {
          const nextSlots = await loadSlotsByIds(serviceId as number, date, { announce: false });
          if (!nextSlots.length) {
            appendAssistantMessage(`No openings on ${formatDateLabel(date)}. Try another date?`);
            setStage("SELECT_DATE");
          }
        } else {
          appendAssistantMessage("Tell me which service and date you'd like, and I'll pull up times.");
        }
        break;
      }
      case "show_slots": {
        if (Array.isArray(params.slots)) {
          const nextSlots = params.slots as Slot[];
          setSlots(nextSlots);
          setStage(nextSlots.length ? "SELECT_SLOT" : "SELECT_DATE");
          appendAssistantMessage(describeSlots(nextSlots, dateStr));
        }
        break;
      }
      case "ask_email": {
        setMode("chat");
        appendAssistantMessage("Share your email here and I'll save it for your booking.");
        break;
      }
      case "hold_slot": {
        const serviceId = Number(params.service_id);
        const stylistId = Number(params.stylist_id);
        const date = typeof params.date === "string" ? params.date : "";
        const startTime = typeof params.start_time === "string" ? params.start_time : "";
        if (serviceId && stylistId && date && startTime) {
          await createHoldRequest({
            serviceId,
            stylistId,
            date,
            startTime,
            customerName: params.customer_name as string | undefined,
            customerEmail: params.customer_email as string | undefined,
          });
        } else {
          appendAssistantMessage("I need the service, stylist, date, and time before I can reserve that.");
        }
        break;
      }
      case "confirm_booking": {
        const bookingId = (params.booking_id as string) ?? hold?.booking_id;
        if (bookingId) {
          await confirmBooking(bookingId);
        } else {
          appendAssistantMessage("I don't have a booking on hold yet. Let's pick a time first.");
        }
        break;
      }
      case "get_last_preferred_style": {
        const serviceId = Number(params.service_id || selectedService?.id);
        const email = String(params.customer_email || customerEmail || "").trim();
        if (!serviceId) {
          appendAssistantMessage("Which service should I check for?");
          break;
        }
        if (!email) {
          appendAssistantMessage("What's your email so I can look that up?");
          break;
        }
        const style = await fetchLastPreferredStyle(email, serviceId);
        if (style && hasPreferredStyleData(style)) {
          appendAssistantMessage("I found your last saved style preference.");
        } else {
          appendAssistantMessage("I don't see a saved style for that service yet.");
        }
        break;
      }
      case "set_preferred_style": {
        const serviceId = Number(params.service_id || selectedService?.id);
        const email = String(params.customer_email || customerEmail || "").trim();
        if (!serviceId) {
          appendAssistantMessage("Which service should I save this style for?");
          break;
        }
        const svc = services.find((s) => s.id === serviceId);
        if (svc) {
          setSelectedService(svc);
        }
        await savePreferredStyle(
          {
            text: params.preferred_style_text as string | undefined,
            image_url: params.preferred_style_image_url as string | undefined,
          },
          { emailOverride: email, serviceIdOverride: serviceId }
        );
        break;
      }
      case "apply_same_as_last_time": {
        const email = String(params.customer_email || customerEmail || "").trim();
        const serviceId = Number(params.service_id || selectedService?.id);
        await applySameAsLastTime(email || undefined, serviceId || undefined);
        break;
      }
      case "skip_preferred_style": {
        await skipPreferredStyle();
        break;
      }
      case "confirm_date": {
        // Store tentative date for confirmation
        if (params.tentative_date) {
          setTentativeDate(params.tentative_date as string);
        }
        break;
      }
      default:
        break;
    }
  }

  async function createHoldRequest(args: {
    serviceId: number;
    stylistId: number;
    date: string;
    startTime: string;
    customerName?: string;
    customerEmail?: string;
    slot?: Slot;
    announce?: boolean;
    autoConfirm?: boolean;
  }) {
    const svc = services.find((s) => s.id === args.serviceId) || selectedService;
    const secondaryService =
      comboAccepted && comboOtherService ? comboOtherService : null;
    if (!svc) {
      appendAssistantMessage("Please pick a service to continue.");
      return;
    }

    // Use params from AI action, fallback to state
    const email = args.customerEmail?.trim() || customerEmail.trim();
    const name = args.customerName?.trim() || customerName.trim() || "Guest";
    
    if (!email) {
      appendAssistantMessage("I need your email address to hold the slot. What's your email?");
      return;
    }

    // Update state with collected info
    if (args.customerEmail) setCustomerEmail(args.customerEmail);
    if (args.customerName) setCustomerName(args.customerName);
    
    setSelectedService(svc);
    setMode("chat");
    const announceHold = args.announce !== false;
    const autoConfirm = Boolean(args.autoConfirm);

    try {
      setStage("HOLDING");
      const [holdHour, holdMinute] = args.startTime.split(":").map(Number);
      const urlSlot: Slot | undefined =
        args.slot ||
        slots.find((slot) => {
          const hm = getHourMinuteInTimeZone(slot.start_time, shopTimezone);
          return slot.stylist_id === args.stylistId && hm.hour === holdHour && hm.minute === holdMinute;
        });

    // Send promo_id if we have an applied promo from an earlier trigger point
    const promoIdToSend = appliedPromo?.id ?? null;

    const payload = {
      service_id: svc.id,
      secondary_service_id: secondaryService?.id ?? null,
      date: args.date,
      start_time: args.startTime,
      stylist_id: args.stylistId,
      customer_name: name,
      customer_email: email,
      customer_phone: customerPhone || undefined,
      tz_offset_minutes: getTimeZoneOffsetMinutes(shopTimezone, args.date),
      promo_id: promoIdToSend,
    };

      const res = await fetch(`${API_BASE}/bookings/hold`, {
        method: "POST",
        headers: getShopHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        setHold(data);
        // Remove the held slot from current view so it can't be selected again.
        setSlots((prev) =>
          prev.filter((slot) => {
            const hm = getHourMinuteInTimeZone(slot.start_time, shopTimezone);
            return !(slot.stylist_id === args.stylistId && hm.hour === holdHour && hm.minute === holdMinute);
          })
        );
        if (urlSlot) {
          setSelectedSlot(urlSlot);
        } else {
          const startIso = toUtcIsoFromShopDateTime(args.date, args.startTime, shopTimezone);
          const dateObj = new Date(startIso);
          const totalDurationMinutes =
            svc.duration_minutes + (secondaryService?.duration_minutes ?? 0);
          setSelectedSlot({
            stylist_id: args.stylistId,
            stylist_name: "Selected stylist",
            start_time: dateObj.toISOString(),
            end_time: new Date(dateObj.getTime() + (totalDurationMinutes || 30) * 60000).toISOString(),
          });
        }
        setStage("CONFIRMING");
        if (announceHold) {
          appendAssistantMessage("Slot reserved. Tap Confirm booking to finalize.");
        }
        // Note: AFTER_HOLD_CREATED trigger removed - promos applied earlier at AFTER_EMAIL_CAPTURE/AFTER_SERVICE_SELECTED
        // Immediately refresh booking list for this email
        if (email) {
          await trackBookings(email);
        }
        if (autoConfirm) {
          await confirmBooking(data.booking_id);
        }
      } else {
        appendAssistantMessage("This slot is no longer available. Please pick another time.");
        setStage("SELECT_SLOT");
      }
    } catch {
      appendAssistantMessage("I had trouble reserving that slot. Please try again or pick another time.");
      setStage("SELECT_SLOT");
    }
  }

  async function confirmBooking(bookingId?: string) {
    const targetBookingId = bookingId ?? hold?.booking_id;
    if (!targetBookingId) return;

    setConfirmLoading(true);
    try {
      const res = await fetch(`${API_BASE}/bookings/confirm`, {
        method: "POST",
        headers: getShopHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ booking_id: targetBookingId }),
      });

      if (res.ok) {
        setConfirmed(true);
        setStage("DONE");
        appendAssistantMessage("You're all set. Your booking is confirmed.");
        if (customerEmail.trim()) {
          await trackBookings(customerEmail.trim());
        }
      } else {
        alert("Failed to confirm booking. The hold may have expired.");
      }
    } catch {
      alert("Failed to confirm booking. Please try again.");
    } finally {
      setConfirmLoading(false);
    }
  }

  async function handleDownloadCalendarIcs(opts: {
    bookingId: string;
    summary: string;
    description: string;
    startTimeIso: string;
    endTimeIso: string;
    proofEmail?: string | null;
    proofPhone?: string | null;
    status?: "CONFIRMED" | "TENTATIVE";
  }) {
    const slug = shopInfo?.slug ?? resolvedShopSlug ?? DEFAULT_SHOP_SLUG;
    const email = (opts.proofEmail || customerEmail || "").trim();
    const phone = (opts.proofPhone || customerPhone || "").trim();
    const filename = `${slug}-${opts.bookingId}.ics`;

    if (opts.bookingId && slug && (email || phone)) {
      try {
        const url = buildApiUrl(
          `/s/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(opts.bookingId)}/calendar.ics`
        );
        if (email) url.searchParams.set("email", email);
        else if (phone) url.searchParams.set("phone", phone);

        const res = await fetch(url.toString(), { headers: getShopHeaders() });
        if (res.ok) {
          const text = await res.text();
          if (text.includes("BEGIN:VCALENDAR")) {
            downloadIcsFile(filename, text);
            return;
          }
        }
      } catch {
        // Fall through to deterministic RFC 5545 client generation when offline.
      }
    }

    const startUtc = new Date(opts.startTimeIso);
    const endUtc = new Date(opts.endTimeIso);
    if (Number.isNaN(startUtc.getTime()) || Number.isNaN(endUtc.getTime())) {
      return;
    }
    const content = buildIcsContent({
      uid: `${opts.bookingId || "booking"}@${slug}.convo.app`,
      startUtc,
      endUtc,
      summary: opts.summary,
      description: opts.description,
      location: shopInfo?.name || "Salon Studio",
      status: opts.status ?? "CONFIRMED",
    });
    downloadIcsFile(filename, content);
  }

  async function trackBookings(overrideIdentity?: string) {
    const identity = (overrideIdentity || trackIdentity || trackEmail || customerEmail).trim();
    if (!identity) {
      setTrackError("Enter your email or phone number.");
      return;
    }

    setTrackLoading(true);
    setTrackError("");
    setTrackResults([]);
    try {
      // Determine if input is phone or email
      const isPhone = /^[\d\s\-\+\(\)]+$/.test(identity);
      const url = buildApiUrl(`/bookings/${isPhone ? 'lookup' : 'track'}`);
      url.searchParams.set(isPhone ? "phone" : "email", identity);
      const res = await fetch(url.toString(), { headers: getShopHeaders() });
      if (res.ok) {
        const data: BookingTrack[] = await res.json();
        setTrackResults(data);
        setSelectedTrackBooking(null);
        setLastTrackedIdentity(identity.toLowerCase());
        if (data.length === 0) {
          setTrackError(`No bookings found for this ${isPhone ? 'phone number' : 'email'} yet.`);
        }
      } else {
        setTrackError("Unable to fetch bookings right now.");
      }
    } catch {
      setTrackError("Unable to fetch bookings right now.");
    } finally {
      setTrackLoading(false);
    }
  }

  function resetBooking() {
    setSelectedService(null);
    setSelectedSlot(null);
    setSlots([]);
    setHold(null);
    setConfirmed(false);
    setCustomerName("");
    setCustomerEmail("");
    resetPreferredStyleState();
    setStage("CAPTURE_EMAIL");
    setAppliedPromo(null);
    setComboServiceId(null);
    setComboChoice(null);
    setSuggestedChips(null);
    setTentativeDate(null);
  }

  // Generate next 7 days in shop timezone for date selection
  const dateOptions = useMemo(() => {
    const todayInShop = getDateInTimeZone(shopTimezone);
    const dates = [];
    for (let i = 0; i < 7; i++) {
      const value = addDaysToDateString(todayInShop, i);
      dates.push({
        value,
        label:
          i === 0
            ? "Today"
            : i === 1
            ? "Tomorrow"
            : formatDateInTimeZone(value, shopTimezone, {
                weekday: "short",
                month: "short",
                day: "numeric",
              }),
      });
    }
    return dates;
  }, [shopTimezone]);

  // Confirmation success popup (dismissible)
  const [showConfirmationPopup, setShowConfirmationPopup] = useState(false);

  // Show popup when confirmed
  React.useEffect(() => {
    if (confirmed) {
      setShowConfirmationPopup(true);
    }
  }, [confirmed]);

  // Close open modals on Escape
  useEffect(() => {
    if (!showConfirmationPopup && !selectedTrackBooking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedTrackBooking) {
          setSelectedTrackBooking(null);
        } else if (showConfirmationPopup) {
          setShowConfirmationPopup(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showConfirmationPopup, selectedTrackBooking]);

  const dismissConfirmation = () => {
    setShowConfirmationPopup(false);
  };

  const bookAnotherAndDismiss = () => {
    setShowConfirmationPopup(false);
    resetBooking();
  };

  const basePriceCents =
    (selectedService?.price_cents ?? 0) +
    (comboAccepted && comboOtherService ? comboOtherService.price_cents : 0);
  
  // Use the backend's discount if available (from hold), otherwise calculate from appliedPromo
  const actualDiscountCents = hold?.discount_cents ?? 0;
  const calculatedDiscountCents = appliedPromo 
    ? getPromoDiscountCents(appliedPromo, basePriceCents)
    : 0;
  const discountCents = hold ? actualDiscountCents : calculatedDiscountCents;
  const totalCents = Math.max(basePriceCents - discountCents, 0);
  
  const promoTotals = useMemo(
    () => ({ totalCents, discountCents }),
    [totalCents, discountCents]
  );

  const bookingModeOptions: readonly SegmentedOption<BookingMode>[] = [
    {
      value: "chat",
      label: "AI Assistant",
      icon: <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />,
    },
    {
      value: "track",
      label: "Bookings",
      icon: <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
      <BackendWakeupBanner />

      {/* Confirmation Popup */}
      {showConfirmationPopup && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-confirmation-modal-title"
            className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-sm w-full relative"
          >
            <button
              type="button"
              onClick={dismissConfirmation}
              aria-label="Close confirmation dialog"
              className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="w-14 h-14 bg-emerald-500/15 rounded-full flex items-center justify-center mx-auto mb-4 border border-emerald-500/30">
              <Check className="w-7 h-7 text-emerald-300" aria-hidden="true" />
            </div>

            <h2
              id="chat-confirmation-modal-title"
              className="text-xl font-semibold text-slate-50 text-center mb-1"
            >
              Booking Confirmed
            </h2>
            <p className="text-sm text-slate-300 text-center mb-4">
              Confirmation sent to your email.
            </p>

            <div className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 text-sm space-y-2 mb-4">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Service</span>
                <span className="font-medium text-slate-50 text-right">
                  {combinedServiceLabel}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Date</span>
                <span className="font-medium text-slate-50">
                  {formatDateLabel(dateStr)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Time</span>
                <span className="font-medium text-slate-50">
                  {selectedSlot && formatTime(selectedSlot.start_time)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Stylist</span>
                <span className="font-medium text-slate-50">
                  {selectedSlot?.stylist_name}
                </span>
              </div>
              <div className="border-t border-slate-700/80 pt-2 flex justify-between gap-2">
                <span className="text-slate-400">Subtotal</span>
                <span className="font-medium text-slate-50 tabular-nums">
                  {formatMoney(basePriceCents)}
                </span>
              </div>
              {(promoTotals.discountCents > 0 ||
                (appliedPromo &&
                  (appliedPromo.type !== "SERVICE_COMBO_PROMO" ||
                    comboAccepted))) && (
                <div className="flex justify-between gap-2 text-sm">
                  <span className="text-slate-400">Promotion</span>
                  <span className="font-medium text-emerald-300 tabular-nums">
                    {promoTotals.discountCents > 0
                      ? `- ${formatMoney(promoTotals.discountCents)}`
                      : "Applied"}
                  </span>
                </div>
              )}
              <div className="border-t border-slate-700/80 pt-2 flex justify-between gap-2">
                <span className="text-slate-400">Total</span>
                <span className="font-semibold text-indigo-300 tabular-nums">
                  {selectedService && formatMoney(promoTotals.totalCents)}
                </span>
              </div>
            </div>

            {hold?.booking_id && selectedSlot && (
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() =>
                  handleDownloadCalendarIcs({
                    bookingId: hold.booking_id,
                    summary: `${combinedServiceLabel || "Appointment"} with ${selectedSlot.stylist_name}`,
                    description: `Appointment at ${shopInfo?.name || "Studio"} for ${customerName || "Guest"}`,
                    startTimeIso: selectedSlot.start_time,
                    endTimeIso: selectedSlot.end_time,
                    proofEmail: customerEmail,
                    proofPhone: customerPhone,
                    status: "CONFIRMED",
                  })
                }
                className="w-full mb-2.5"
              >
                <Calendar className="w-4 h-4" aria-hidden="true" />
                <span>Add to Calendar (.ics)</span>
              </Button>
            )}

            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={bookAnotherAndDismiss}
              className="w-full"
            >
              Book another appointment
            </Button>
          </div>
        </div>
      )}

      {/* Preferred Style Modal */}
      {selectedTrackBooking && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="track-style-modal-title"
            className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-md w-full relative"
          >
            <button
              type="button"
              onClick={() => setSelectedTrackBooking(null)}
              aria-label="Close preferred style dialog"
              className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="mb-4 pr-8">
              <h3
                id="track-style-modal-title"
                className="text-lg font-semibold text-slate-50"
              >
                Preferred style
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {selectedTrackBooking.secondary_service_name
                  ? `${selectedTrackBooking.service_name} + ${selectedTrackBooking.secondary_service_name}`
                  : selectedTrackBooking.service_name}{" "}
                · {formatTime(selectedTrackBooking.start_time)}
              </p>
            </div>
            {selectedTrackBooking.preferred_style_text && (
              <p className="text-sm text-slate-200 whitespace-pre-wrap mb-4">
                {selectedTrackBooking.preferred_style_text}
              </p>
            )}
            {selectedTrackBooking.preferred_style_image_url && (
              <div className="rounded-xl overflow-hidden border border-slate-800/90 bg-[#090d16]">
                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic customer style reference URL */}
                <img
                  src={selectedTrackBooking.preferred_style_image_url}
                  alt="Preferred style"
                  className="w-full max-h-64 object-cover"
                />
              </div>
            )}
            {!selectedTrackBooking.preferred_style_text &&
              !selectedTrackBooking.preferred_style_image_url && (
                <p className="text-sm text-slate-400">
                  No preferred style saved for this booking.
                </p>
              )}
          </div>
        </div>
      )}

      {/* Header */}
      <PortalHeader
        subtitle={
          shopError ||
          (shopInfo
            ? `${shopInfo.name} · ${shopTzLabel}`
            : "Multi-Tenant Salon Chat")
        }
        rightSlot={
          <div className="flex items-center gap-2.5">
            <LinkButton
              href={
                resolvedShopSlug
                  ? `/s/${encodeURIComponent(resolvedShopSlug)}/owner`
                  : "/owner-landing"
              }
              variant="secondary"
              size="sm"
            >
              Owner
            </LinkButton>
            <SegmentedControl
              options={bookingModeOptions}
              value={mode}
              onChange={setMode}
              ariaLabel="Booking modes"
              size="sm"
            />
          </div>
        }
      />

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 flex-1">
        {mode === "chat" && (
          <div className="max-w-4xl mx-auto space-y-6">
            <Card className="overflow-hidden shadow-xl">
              {/* Chat Messages */}
              <div
                role="log"
                aria-live="polite"
                aria-label="Booking assistant conversation"
                className="h-[58vh] overflow-y-auto p-6 space-y-4 scrollbar-hide"
              >
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[82%] px-4 py-3 rounded-2xl ${
                        m.role === "user"
                          ? "bg-indigo-500 text-white rounded-br-sm"
                          : "bg-[#182034] border border-slate-700/80 text-slate-100 rounded-bl-sm"
                      }`}
                    >
                      <p className="text-sm sm:text-[15px] leading-relaxed">
                        {m.text}
                      </p>
                    </div>
                  </div>
                ))}

                {isLoading && (
                  <div
                    role="status"
                    aria-label="Assistant is typing"
                    className="flex justify-start"
                  >
                    <div className="bg-[#182034] border border-slate-700/80 px-4 py-3 rounded-2xl rounded-bl-sm">
                      <div className="flex gap-1.5" aria-hidden="true">
                        <span
                          className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce"
                          style={{ animationDelay: "0ms" }}
                        />
                        <span
                          className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce"
                          style={{ animationDelay: "150ms" }}
                        />
                        <span
                          className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce"
                          style={{ animationDelay: "300ms" }}
                        />
                      </div>
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              {/* Guardrailed Controls */}
              {stage === "SELECT_SERVICE" && services.length > 0 && (
                <div className="px-6 pb-4">
                  <p className="text-xs font-medium text-slate-300 mb-2.5 flex items-center gap-1.5">
                    <Sparkles
                      className="w-3.5 h-3.5 text-indigo-300"
                      aria-hidden="true"
                    />
                    Choose a service:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {services.map((svc) => (
                      <button
                        type="button"
                        key={svc.id}
                        onClick={() => onSelectService(svc)}
                        className="px-3.5 py-2 rounded-xl bg-[#182034] border border-slate-700/80 text-slate-200 hover:text-slate-50 hover:border-indigo-400/60 text-sm font-medium transition-colors cursor-pointer"
                      >
                        {svc.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {stage === "PREFERRED_STYLE" && selectedService && (
                <div className="px-6 pb-4">
                  <p className="text-xs font-medium text-slate-300 mb-2.5 flex items-center gap-1.5">
                    <Sparkles
                      className="w-3.5 h-3.5 text-indigo-300"
                      aria-hidden="true"
                    />
                    Preferred style for {selectedService.name}?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {hasPreferredStyleData(lastPreferredStyle) && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => applySameAsLastTime()}
                      >
                        Same as last time
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setStyleMode("text");
                        setStyleDraftText("");
                        setStyleDraftImageUrl(null);
                      }}
                    >
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      Type it
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => styleFileInputRef.current?.click()}
                      disabled={styleUploading}
                    >
                      {styleUploading ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {styleUploading ? "Uploading..." : "Add image"}
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => skipPreferredStyle()}
                    >
                      Skip
                    </Button>
                  </div>

                  {styleMode !== "idle" && (
                    <div className="mt-4 rounded-xl p-4 space-y-3 bg-[#182034] border border-slate-700/80">
                      {styleDraftImageUrl && (
                        <div className="rounded-xl overflow-hidden border border-slate-700/80 bg-[#090d16]">
                          {/* eslint-disable-next-line @next/next/no-img-element -- dynamic uploaded style draft image URL */}
                          <img
                            src={styleDraftImageUrl}
                            alt="Preferred style"
                            className="w-full max-h-48 object-cover"
                          />
                        </div>
                      )}
                      <Textarea
                        value={styleDraftText}
                        onChange={(event) =>
                          setStyleDraftText(event.target.value)
                        }
                        placeholder="Describe your preferred style (optional if you uploaded an image)."
                        aria-label="Preferred style notes"
                        rows={3}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            savePreferredStyle({
                              text: styleDraftText,
                              image_url: styleDraftImageUrl ?? undefined,
                            })
                          }
                          disabled={styleSaving}
                        >
                          {styleSaving ? "Saving..." : "Save preference"}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setStyleMode("idle");
                            setStyleDraftText("");
                            setStyleDraftImageUrl(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                      {styleError && (
                        <p role="alert" className="text-xs text-rose-300">
                          {styleError}
                        </p>
                      )}
                    </div>
                  )}

                  {styleMode === "idle" && styleError && (
                    <p role="alert" className="mt-3 text-xs text-rose-300">
                      {styleError}
                    </p>
                  )}

                  {appliedPromo?.type === "SERVICE_COMBO_PROMO" &&
                    comboOtherService &&
                    comboChoice === "pending" && (
                      <div className="mt-4 rounded-xl p-4 bg-[#182034] border border-indigo-500/35">
                        <p className="text-sm text-slate-50 font-medium flex items-center gap-2">
                          <Sparkles
                            className="w-4 h-4 text-indigo-300"
                            aria-hidden="true"
                          />
                          Bundle this with {comboOtherService.name} for the combo offer?
                        </p>
                        <p className="text-xs text-slate-300 mt-1">
                          You can add it now or skip the combo.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              if (comboOtherServiceId) {
                                setComboServiceId(comboOtherServiceId);
                                setComboChoice("accepted");
                                appendAssistantMessage(
                                  `Added ${comboOtherService.name} to your booking.`
                                );
                              }
                            }}
                          >
                            Add {comboOtherService.name}
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setComboChoice("declined");
                              setComboServiceId(null);
                              appendAssistantMessage(
                                "No problem, we'll keep just the main service."
                              );
                            }}
                          >
                            No thanks
                          </Button>
                        </div>
                      </div>
                    )}

                  {comboChoice === "accepted" && comboOtherService && (
                    <p className="mt-3 text-xs text-emerald-300 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Combo added: {comboOtherService.name}.
                    </p>
                  )}

                  <input
                    ref={styleFileInputRef}
                    type="file"
                    accept="image/*"
                    aria-label="Upload preferred style image"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) {
                        handleStyleImageUpload(file);
                      }
                      event.currentTarget.value = "";
                    }}
                  />
                </div>
              )}

              {suggestedChips && suggestedChips.length > 0 && (
                <div className="px-6 pb-4">
                  <div className="flex flex-wrap gap-2">
                    {suggestedChips.map((chip) => (
                      <button
                        type="button"
                        key={chip}
                        onClick={() => {
                          setSuggestedChips(null);
                          if (chip.toLowerCase() === "no") {
                            setTentativeDate(null);
                          }
                          sendMessage(chip);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-[#182034] border border-slate-700/80 text-slate-200 hover:text-slate-50 hover:border-indigo-400/60 text-sm transition-colors cursor-pointer"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {stage === "SELECT_DATE" && selectedService && !suggestedChips && (
                <div className="px-6 pb-4">
                  <p className="text-xs font-medium text-slate-300 mb-2.5 flex items-center gap-1.5">
                    <Calendar
                      className="w-3.5 h-3.5 text-indigo-300"
                      aria-hidden="true"
                    />
                    Pick a date:
                  </p>
                  {appliedPromo?.type === "SERVICE_COMBO_PROMO" &&
                    comboOtherService &&
                    comboChoice === "pending" && (
                      <div className="mb-4 rounded-xl p-4 bg-[#182034] border border-indigo-500/35">
                        <p className="text-sm text-slate-50 font-medium flex items-center gap-2">
                          <Sparkles
                            className="w-4 h-4 text-indigo-300"
                            aria-hidden="true"
                          />
                          Bundle this with {comboOtherService.name} for the combo offer?
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              if (comboOtherServiceId) {
                                setComboServiceId(comboOtherServiceId);
                                setComboChoice("accepted");
                                appendAssistantMessage(
                                  `Added ${comboOtherService.name} to your booking.`
                                );
                              }
                            }}
                          >
                            Add {comboOtherService.name}
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setComboChoice("declined");
                              setComboServiceId(null);
                              appendAssistantMessage(
                                "No problem, we'll keep just the main service."
                              );
                            }}
                          >
                            No thanks
                          </Button>
                        </div>
                      </div>
                    )}
                  <div className="flex flex-wrap gap-2">
                    {dateOptions.map((opt) => (
                      <button
                        type="button"
                        key={opt.value}
                        onClick={() => onSelectDate(opt.value)}
                        className="px-3.5 py-2 rounded-xl bg-[#182034] border border-slate-700/80 text-slate-200 hover:text-slate-50 hover:border-indigo-400/60 text-sm transition-colors cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {stage === "SELECT_SLOT" && slots.length > 0 && !suggestedChips && (
                <div className="px-6 pb-4">
                  <p className="text-xs font-medium text-slate-300 mb-2.5 flex items-center gap-1.5">
                    <Clock
                      className="w-3.5 h-3.5 text-indigo-300"
                      aria-hidden="true"
                    />
                    Pick a time:
                  </p>
                  <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto scrollbar-hide">
                    {Array.from(
                      new Set(slots.map((s) => formatTime(s.start_time)))
                    ).map((timeStr) => (
                      <button
                        type="button"
                        key={timeStr}
                        onClick={() => onSelectTime(timeStr)}
                        className="px-3.5 py-2 rounded-xl bg-[#182034] border border-slate-700/80 text-slate-200 hover:text-slate-50 hover:border-indigo-400/60 text-sm transition-colors cursor-pointer"
                      >
                        {timeStr}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {stage === "SELECT_STYLIST" &&
                selectedTime &&
                !suggestedChips && (
                  <div className="px-6 pb-4">
                    <p className="text-xs font-medium text-slate-300 mb-2.5 flex items-center gap-1.5">
                      <User
                        className="w-3.5 h-3.5 text-indigo-300"
                        aria-hidden="true"
                      />
                      Choose a stylist for {selectedTime}:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {slots
                        .filter((s) => formatTime(s.start_time) === selectedTime)
                        .map((slot) => (
                          <button
                            type="button"
                            key={slot.stylist_id}
                            onClick={() =>
                              onSelectStylist(slot.stylist_id, slot.stylist_name)
                            }
                            className="px-3.5 py-2 rounded-xl bg-[#182034] border border-slate-700/80 text-slate-200 hover:text-slate-50 hover:border-indigo-400/60 text-sm transition-colors cursor-pointer"
                          >
                            {slot.stylist_name}
                          </button>
                        ))}
                    </div>
                  </div>
                )}

              {stage === "CONFIRMING" && hold && !confirmed && (
                <div className="px-6 pb-4">
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    onClick={() => confirmBooking()}
                    disabled={confirmLoading}
                    className="w-full"
                  >
                    {confirmLoading ? "Confirming..." : "Confirm booking"}
                  </Button>
                </div>
              )}

              {/* Chat Input */}
              <div className="border-t border-slate-800/90 p-4 bg-[#0e1422]">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendMessage(inputValue);
                  }}
                  className="flex items-center gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <Input
                      type="text"
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      placeholder="Type your message..."
                      aria-label="Chat message"
                      disabled={isLoading}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    aria-label="Send message"
                    disabled={!inputValue.trim() || isLoading}
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </form>
              </div>
            </Card>

            {(customerName || customerEmail || hold) && (
              <Card className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-50">
                      Booking Status
                    </p>
                    <div className="flex flex-wrap gap-3 mt-1 text-xs text-slate-300">
                      {customerName && (
                        <span className="flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                          {customerName}
                        </span>
                      )}
                      {customerEmail && (
                        <span className="flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                          {customerEmail}
                        </span>
                      )}
                      {hold && (
                        <span className="text-emerald-300 font-medium flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Slot held
                        </span>
                      )}
                      {confirmed && (
                        <span className="text-emerald-300 font-medium flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Confirmed!
                        </span>
                      )}
                    </div>
                  </div>
                  {hold && !confirmed && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => confirmBooking()}
                      disabled={confirmLoading}
                    >
                      {confirmLoading ? "..." : "Confirm"}
                    </Button>
                  )}
                </div>
              </Card>
            )}

            {(selectedSlot || hold) && (
              <Card className="p-6 space-y-4">
                <h3 className="text-base font-semibold text-slate-50 flex items-center gap-2">
                  <Sparkles
                    className="w-4 h-4 text-indigo-300"
                    aria-hidden="true"
                  />
                  Booking summary
                </h3>

                <div className="space-y-2.5 text-sm text-slate-200">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Service</span>
                    <span className="font-medium text-slate-50">
                      {combinedServiceLabel || "Select a service"}
                    </span>
                  </div>
                  {selectedService && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Subtotal</span>
                      <span className="font-medium text-slate-50 tabular-nums">
                        {formatMoney(basePriceCents)}
                      </span>
                    </div>
                  )}
                  {selectedService &&
                    appliedPromo &&
                    (appliedPromo.type !== "SERVICE_COMBO_PROMO" ||
                      comboAccepted) && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Promotion</span>
                        <span className="font-medium text-emerald-300 tabular-nums">
                          {promoTotals.discountCents > 0
                            ? `- ${formatMoney(promoTotals.discountCents)}`
                            : "Applied"}
                        </span>
                      </div>
                    )}
                  {selectedService && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Total</span>
                      <span className="font-semibold text-indigo-300 tabular-nums">
                        {formatMoney(promoTotals.totalCents)}
                      </span>
                    </div>
                  )}
                  {selectedSlot && (
                    <>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Date</span>
                        <span className="font-medium text-slate-50">
                          {formatDateLabel(dateStr)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Time</span>
                        <span className="font-medium text-slate-50">
                          {formatTime(selectedSlot.start_time)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Stylist</span>
                        <span className="font-medium text-slate-50">
                          {selectedSlot.stylist_name}
                        </span>
                      </div>
                    </>
                  )}
                  {hold && (
                    <div className="flex items-center gap-2 text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs">
                      <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        Slot reserved for 5 minutes. Confirm to lock it in.
                      </span>
                    </div>
                  )}
                </div>

                {hold && !confirmed && (
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    onClick={() => confirmBooking()}
                    disabled={confirmLoading}
                    className="w-full"
                  >
                    {confirmLoading ? "Confirming..." : "Confirm booking"}
                  </Button>
                )}
                {hold && confirmed && selectedSlot && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() =>
                      handleDownloadCalendarIcs({
                        bookingId: hold.booking_id,
                        summary: `${combinedServiceLabel || "Appointment"} with ${selectedSlot.stylist_name}`,
                        description: `Appointment at ${shopInfo?.name || "Studio"} for ${customerName || "Guest"}`,
                        startTimeIso: selectedSlot.start_time,
                        endTimeIso: selectedSlot.end_time,
                        proofEmail: customerEmail,
                        proofPhone: customerPhone,
                        status: "CONFIRMED",
                      })
                    }
                    className="w-full"
                  >
                    <Calendar className="w-4 h-4" aria-hidden="true" />
                    <span>Add to Calendar (.ics)</span>
                  </Button>
                )}
              </Card>
            )}

            <p className="text-center text-slate-400 text-xs flex items-center justify-center gap-1.5">
              <Sparkles
                className="w-3.5 h-3.5 text-indigo-300"
                aria-hidden="true"
              />
              <span>Multi-tenant booking assistant · Available 24/7</span>
            </p>
          </div>
        )}

        {mode === "track" && (
          <div className="max-w-3xl mx-auto">
            <Card className="p-6 sm:p-8">
              <div className="flex items-center justify-between gap-4 mb-6">
                <div>
                  <Badge variant="accent">Track Bookings</Badge>
                  <h2 className="text-2xl font-semibold text-slate-50 mt-2">
                    Find your bookings
                  </h2>
                  <p className="text-sm text-slate-300 mt-1">
                    Enter your email or phone number to check status and details.
                  </p>
                </div>
                <div className="hidden sm:flex w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 items-center justify-center">
                  <Calendar className="w-6 h-6" aria-hidden="true" />
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  trackBookings();
                }}
                className="flex flex-col sm:flex-row gap-3"
              >
                <div className="flex-1 min-w-0">
                  <Input
                    type="text"
                    value={trackIdentity}
                    onChange={(e) => setTrackIdentity(e.target.value)}
                    placeholder="Email or phone number"
                    aria-label="Email or phone number"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={trackLoading || !trackIdentity.trim()}
                >
                  {trackLoading ? "Checking..." : "View bookings"}
                </Button>
              </form>

              {trackError && (
                <div
                  role="alert"
                  className="mt-4 p-3 rounded-xl bg-rose-500/15 text-rose-300 text-sm border border-rose-500/30"
                >
                  {trackError}
                </div>
              )}

              <div className="mt-6 space-y-4">
                {trackResults.map((b) => {
                  const hasStyle = Boolean(
                    (b.preferred_style_text && b.preferred_style_text.trim()) ||
                      b.preferred_style_image_url
                  );
                  return (
                    <div
                      key={b.booking_id}
                      onClick={() => {
                        if (hasStyle) setSelectedTrackBooking(b);
                      }}
                      className={`rounded-2xl p-5 bg-[#182034] border border-slate-700/80 ${
                        hasStyle
                          ? "cursor-pointer hover:border-indigo-400/50"
                          : ""
                      } transition-colors`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs text-slate-300">
                            {formatDateInTimeZone(b.start_time, shopTimezone, {
                              weekday: "long",
                              month: "long",
                              day: "numeric",
                            })}
                          </p>
                          <h3 className="text-lg font-semibold text-slate-50 mt-0.5">
                            {b.secondary_service_name
                              ? `${b.service_name} + ${b.secondary_service_name}`
                              : b.service_name}
                          </h3>
                          <p className="text-sm text-slate-300">
                            With {b.stylist_name}
                          </p>
                        </div>
                        <Badge
                          variant={
                            b.status === "CONFIRMED"
                              ? "success"
                              : b.status === "HOLD"
                                ? "warning"
                                : "neutral"
                          }
                        >
                          {b.status}
                        </Badge>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-300">
                        <div className="flex items-center gap-1.5">
                          <Clock
                            className="w-4 h-4 text-indigo-300"
                            aria-hidden="true"
                          />
                          <span>
                            {formatTime(b.start_time)} - {formatTime(b.end_time)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <User
                            className="w-4 h-4 text-indigo-300"
                            aria-hidden="true"
                          />
                          <span>{b.customer_name || "Guest"}</span>
                        </div>
                        {b.total_price_cents != null && (
                          <div className="flex items-center gap-1.5">
                            <DollarSign
                              className="w-4 h-4 text-emerald-300"
                              aria-hidden="true"
                            />
                            {b.discount_cents && b.discount_cents > 0 ? (
                              <span className="tabular-nums">
                                <span className="line-through text-slate-400 mr-1.5">
                                  {formatMoney(
                                    (b.service_price_cents || 0) +
                                      (b.secondary_service_price_cents || 0)
                                  )}
                                </span>
                                <span className="text-emerald-300 font-semibold">
                                  {formatMoney(b.total_price_cents)}
                                </span>
                              </span>
                            ) : (
                              <span className="tabular-nums font-medium">
                                {formatMoney(b.total_price_cents)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {(hasStyle ||
                        b.status === "CONFIRMED" ||
                        b.status === "HOLD") && (
                        <div className="mt-4 flex flex-wrap items-center gap-2.5">
                          {(b.status === "CONFIRMED" || b.status === "HOLD") && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={(event) => {
                                event.stopPropagation();
                                const svcLabel = b.secondary_service_name
                                  ? `${b.service_name} + ${b.secondary_service_name}`
                                  : b.service_name;
                                handleDownloadCalendarIcs({
                                  bookingId: b.booking_id,
                                  summary: `${svcLabel} with ${b.stylist_name}`,
                                  description: `Appointment at ${shopInfo?.name || "Studio"} for ${b.customer_name || "Guest"}`,
                                  startTimeIso: b.start_time,
                                  endTimeIso: b.end_time,
                                  proofEmail: b.customer_email || customerEmail || trackIdentity,
                                  proofPhone: b.customer_phone || customerPhone || trackIdentity,
                                  status:
                                    b.status === "CONFIRMED"
                                      ? "CONFIRMED"
                                      : "TENTATIVE",
                                });
                              }}
                            >
                              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Add to Calendar (.ics)</span>
                            </Button>
                          )}
                          {hasStyle && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedTrackBooking(b);
                              }}
                            >
                              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                              View preferred style
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {!trackLoading &&
                  !trackResults.length &&
                  lastTrackedIdentity &&
                  !trackError && (
                    <p className="text-sm text-slate-300">
                      No bookings found for {lastTrackedIdentity} yet.
                    </p>
                  )}
              </div>
            </Card>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-800/90 bg-[#090d16]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p>© 2026 Convo · Multi-Tenant Booking Platform</p>
          <div className="flex items-center gap-5">
            <a href="#" className="text-slate-300 hover:text-slate-50 transition-colors">
              Privacy
            </a>
            <a href="#" className="text-slate-300 hover:text-slate-50 transition-colors">
              Terms
            </a>
            <a href="#" className="text-slate-300 hover:text-slate-50 transition-colors">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#090d16] text-slate-50 flex items-center justify-center">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Loader2
              className="w-4 h-4 animate-spin text-indigo-400"
              aria-hidden="true"
            />
            <span>Loading booking assistant...</span>
          </div>
        </div>
      }
    >
      <ChatPageContent />
    </Suspense>
  );
}
