/**
 * Self-contained, internally consistent read-only demo dataset for `/demo/owner`.
 * All dates and appointment slots align to Atelier Hair Studio in America/New_York.
 */

import type {
  AIInsights,
  AnalyticsSummary,
  AuditLogEvent,
  CallSummary,
  CustomerProfile,
  OwnerPromo,
  OwnerSchedule,
  OwnerService,
  OwnerStylist,
  PinStatus,
  TimeOffRequestItem,
} from "@/lib/owner-types";
import type { ServiceBooking } from "@/hooks/useOwnerServiceBookings";
import { getDateInTimeZone, toUtcIsoFromShopDateTime } from "@/lib/timezone";

export const DEMO_SHOP_TIMEZONE = "America/New_York";

export const DEMO_SHOP_INFO = {
  id: 2,
  slug: "atelier-studio",
  name: "Atelier Hair Studio",
  phone: "+15550192834",
  timezone: DEMO_SHOP_TIMEZONE,
  category: "salon",
};

export const DEMO_SERVICES: OwnerService[] = [
  { id: 1, name: "Signature Haircut", duration_minutes: 60, price_cents: 8500 },
  { id: 2, name: "Balayage & Gloss", duration_minutes: 150, price_cents: 24000 },
  { id: 3, name: "Blowout & Style", duration_minutes: 45, price_cents: 6500 },
  { id: 4, name: "Beard Trim & Hot Towel", duration_minutes: 30, price_cents: 4000 },
  { id: 5, name: "Keratin Smoothing", duration_minutes: 120, price_cents: 28000 },
  { id: 6, name: "Express Root Touch-Up", duration_minutes: 75, price_cents: 11500 },
];

export const DEMO_SERVICE_BOOKING_COUNTS: Record<number, number> = {
  1: 2,
  2: 1,
  3: 1,
  4: 1,
  5: 1,
  6: 1,
};

export const DEMO_STYLISTS: OwnerStylist[] = [
  {
    id: 1,
    name: "Elena Rostova",
    work_start: "09:00",
    work_end: "18:00",
    active: true,
    specialties: ["balayage", "color", "gloss"],
    time_off_count: 0,
  },
  {
    id: 2,
    name: "Marcus Vance",
    work_start: "10:00",
    work_end: "19:00",
    active: true,
    specialties: ["haircut", "beard", "fade"],
    time_off_count: 0,
  },
  {
    id: 3,
    name: "Sofia Chen",
    work_start: "09:00",
    work_end: "17:00",
    active: true,
    specialties: ["keratin", "blowout", "styling"],
    time_off_count: 0,
  },
  {
    id: 4,
    name: "Devon Brooks",
    work_start: "11:00",
    work_end: "20:00",
    active: true,
    specialties: ["color", "root-touch-up", "haircut"],
    time_off_count: 1,
  },
];

export const DEMO_PIN_STATUSES: Record<number, PinStatus> = {
  1: { has_pin: true, pin_set_at: "2026-12-15T14:00:00Z" },
  2: { has_pin: true, pin_set_at: "2026-12-15T14:00:00Z" },
  3: { has_pin: true, pin_set_at: "2026-12-15T14:00:00Z" },
  4: { has_pin: true, pin_set_at: "2026-12-15T14:00:00Z" },
};

export const DEMO_PROMOS: OwnerPromo[] = [
  {
    id: 1,
    shop_id: 2,
    type: "FIRST_USER_PROMO",
    trigger_point: "AT_CHAT_START",
    service_id: null,
    discount_type: "PERCENT",
    discount_value: 15,
    constraints_json: { code: "WELCOME15", min_spend_cents: 5000 },
    custom_copy:
      "Welcome to Atelier Hair Studio — use WELCOME15 for 15% off your first visit.",
    start_at_utc: null,
    end_at_utc: null,
    active: true,
    priority: 10,
  },
  {
    id: 2,
    shop_id: 2,
    type: "DAILY_PROMO",
    trigger_point: "AFTER_SERVICE_SELECTED",
    service_id: null,
    discount_type: "FIXED",
    discount_value: 1000,
    constraints_json: { code: "MIDWEEK10", days: ["TUE", "WED", "THU"] },
    custom_copy:
      "Midweek glow: take $10 off Tuesday–Thursday visits with MIDWEEK10.",
    start_at_utc: null,
    end_at_utc: null,
    active: true,
    priority: 5,
  },
];

export function buildDemoSchedule(dateStr?: string): OwnerSchedule {
  const activeDate = dateStr || getDateInTimeZone(DEMO_SHOP_TIMEZONE);
  return {
    date: activeDate,
    stylists: DEMO_STYLISTS,
    bookings: [
      {
        id: "demo-bk-1",
        stylist_id: 1,
        stylist_name: "Elena Rostova",
        service_name: "Balayage & Gloss",
        customer_name: "Maya Lin",
        status: "CONFIRMED",
        preferred_style_text: "Warm caramel dimension, ammonia-free gloss",
        start_time: "10:00 AM",
        end_time: "12:30 PM",
      },
      {
        id: "demo-bk-2",
        stylist_id: 2,
        stylist_name: "Marcus Vance",
        service_name: "Signature Haircut",
        customer_name: "Liam Carter",
        status: "CONFIRMED",
        preferred_style_text: "Textured scissor trim, clean taper neckline",
        start_time: "11:30 AM",
        end_time: "12:30 PM",
      },
      {
        id: "demo-bk-3",
        stylist_id: 4,
        stylist_name: "Devon Brooks",
        service_name: "Express Root Touch-Up",
        customer_name: "Chloe Bennett",
        status: "CONFIRMED",
        preferred_style_text: "Neutral brown 4N blend",
        start_time: "11:30 AM",
        end_time: "12:45 PM",
      },
      {
        id: "demo-bk-4",
        stylist_id: 3,
        stylist_name: "Sofia Chen",
        service_name: "Keratin Smoothing",
        customer_name: "Sofia Patel",
        status: "CONFIRMED",
        preferred_style_text: "Frizz control finish",
        start_time: "2:00 PM",
        end_time: "4:00 PM",
      },
      {
        id: "demo-bk-5",
        stylist_id: 2,
        stylist_name: "Marcus Vance",
        service_name: "Beard Trim & Hot Towel",
        customer_name: "Noah Alvarez",
        status: "CONFIRMED",
        start_time: "2:00 PM",
        end_time: "2:30 PM",
      },
    ],
    time_off: [
      {
        id: 101,
        stylist_id: 4,
        stylist_name: "Devon Brooks",
        start_time: "4:00 PM",
        end_time: "5:30 PM",
        reason: "Color inventory restock",
      },
    ],
  };
}

export function buildDemoServiceBookings(serviceId: number): ServiceBooking[] {
  const today = getDateInTimeZone(DEMO_SHOP_TIMEZONE);
  const slot = (startHHMM: string, endHHMM: string) => ({
    start_time: toUtcIsoFromShopDateTime(today, startHHMM, DEMO_SHOP_TIMEZONE),
    end_time: toUtcIsoFromShopDateTime(today, endHHMM, DEMO_SHOP_TIMEZONE),
  });

  const byService: Record<number, ServiceBooking[]> = {
    1: [
      {
        id: "demo-bk-2",
        customer_name: "Liam Carter",
        customer_email: "liam.carter@example.com",
        customer_phone: "+15550191002",
        stylist_name: "Marcus Vance",
        status: "CONFIRMED",
        ...slot("11:30", "12:30"),
      },
      {
        id: "demo-bk-6",
        customer_name: "Ethan Brooks",
        customer_email: "ethan.brooks@example.com",
        customer_phone: "+15550191006",
        stylist_name: "Elena Rostova",
        status: "CONFIRMED",
        ...slot("15:00", "16:00"),
      },
    ],
    2: [
      {
        id: "demo-bk-1",
        customer_name: "Maya Lin",
        customer_email: "maya.lin@example.com",
        customer_phone: "+15550191001",
        stylist_name: "Elena Rostova",
        status: "CONFIRMED",
        ...slot("10:00", "12:30"),
      },
    ],
    3: [
      {
        id: "demo-bk-7",
        customer_name: "Harper Diaz",
        customer_email: "harper.diaz@example.com",
        customer_phone: "+15550191007",
        stylist_name: "Sofia Chen",
        status: "CONFIRMED",
        ...slot("10:30", "11:15"),
      },
    ],
    4: [
      {
        id: "demo-bk-5",
        customer_name: "Noah Alvarez",
        customer_email: "noah.alvarez@example.com",
        customer_phone: "+15550191004",
        stylist_name: "Marcus Vance",
        status: "CONFIRMED",
        ...slot("14:00", "14:30"),
      },
    ],
    5: [
      {
        id: "demo-bk-4",
        customer_name: "Sofia Patel",
        customer_email: "sofia.patel@example.com",
        customer_phone: "+15550191003",
        stylist_name: "Sofia Chen",
        status: "CONFIRMED",
        ...slot("14:00", "16:00"),
      },
    ],
    6: [
      {
        id: "demo-bk-3",
        customer_name: "Chloe Bennett",
        customer_email: "chloe.bennett@example.com",
        customer_phone: "+15550191005",
        stylist_name: "Devon Brooks",
        status: "CONFIRMED",
        ...slot("11:30", "12:45"),
      },
    ],
  };

  return byService[serviceId] ?? [];
}

export function buildDemoCallSummaries(): CallSummary[] {
  const today = getDateInTimeZone(DEMO_SHOP_TIMEZONE);
  return [
    {
      id: "demo-call-1",
      call_sid: "CA_DEMO_001",
      customer_name: "Maya Lin",
      customer_phone: "+15550191001",
      service: "Balayage & Gloss",
      stylist: "Elena Rostova",
      appointment_date: today,
      appointment_time: "10:00 AM",
      booking_status: "confirmed",
      key_notes: "Requested warm caramel dimension; ammonia-free gloss.",
      created_at: toUtcIsoFromShopDateTime(today, "09:15", DEMO_SHOP_TIMEZONE),
    },
    {
      id: "demo-call-2",
      call_sid: "CA_DEMO_002",
      customer_name: "Liam Carter",
      customer_phone: "+15550191002",
      service: "Signature Haircut",
      stylist: "Marcus Vance",
      appointment_date: today,
      appointment_time: "11:30 AM",
      booking_status: "confirmed",
      key_notes: "Prefers scissor cut around the crown with light taper.",
      created_at: toUtcIsoFromShopDateTime(today, "09:42", DEMO_SHOP_TIMEZONE),
    },
    {
      id: "demo-call-3",
      call_sid: "CA_DEMO_003",
      customer_name: "Sofia Patel",
      customer_phone: "+15550191003",
      service: "Keratin Smoothing",
      stylist: "Sofia Chen",
      appointment_date: today,
      appointment_time: "2:00 PM",
      booking_status: "confirmed",
      key_notes: "Confirmed 2-hour afternoon slot for keratin treatment.",
      created_at: toUtcIsoFromShopDateTime(today, "10:05", DEMO_SHOP_TIMEZONE),
    },
  ];
}

export function buildDemoTimeOffRequests(): TimeOffRequestItem[] {
  const today = getDateInTimeZone(DEMO_SHOP_TIMEZONE);
  return [
    {
      id: 901,
      stylist_id: 4,
      start_date: toUtcIsoFromShopDateTime(today, "16:00", DEMO_SHOP_TIMEZONE),
      end_date: toUtcIsoFromShopDateTime(today, "17:30", DEMO_SHOP_TIMEZONE),
      reason: "Color inventory restock",
      status: "PENDING",
      created_at: toUtcIsoFromShopDateTime(today, "08:30", DEMO_SHOP_TIMEZONE),
      reviewed_at: null,
      reviewer: null,
    },
  ];
}

export const DEMO_ANALYTICS_7D: AnalyticsSummary = {
  range_days: 7,
  start_date: "2026-12-15",
  end_date: "2026-12-21",
  bookings_total: 7,
  completed_count: 7,
  no_show_count: 0,
  cancellation_count: 0,
  no_show_rate: 0.0,
  estimated_revenue_cents: 91000,
  prev_bookings_total: 5,
  bookings_delta: 2,
  prev_no_show_rate: 4.0,
  no_show_rate_delta: -4.0,
  time_distribution: {
    morning: 3,
    afternoon: 4,
    evening: 0,
  },
  by_service: [
    {
      service_id: 5,
      service_name: "Keratin Smoothing",
      bookings: 1,
      completed: 1,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 28000,
    },
    {
      service_id: 2,
      service_name: "Balayage & Gloss",
      bookings: 1,
      completed: 1,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 24000,
    },
    {
      service_id: 1,
      service_name: "Signature Haircut",
      bookings: 2,
      completed: 2,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 17000,
    },
    {
      service_id: 6,
      service_name: "Express Root Touch-Up",
      bookings: 1,
      completed: 1,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 11500,
    },
    {
      service_id: 3,
      service_name: "Blowout & Style",
      bookings: 1,
      completed: 1,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 6500,
    },
    {
      service_id: 4,
      service_name: "Beard Trim & Hot Towel",
      bookings: 1,
      completed: 1,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 4000,
    },
  ],
  by_stylist: [
    {
      stylist_id: 1,
      stylist_name: "Elena Rostova",
      bookings: 2,
      completed: 2,
      no_shows: 0,
      acknowledgement_rate: 100,
    },
    {
      stylist_id: 2,
      stylist_name: "Marcus Vance",
      bookings: 2,
      completed: 2,
      no_shows: 0,
      acknowledgement_rate: 100,
    },
    {
      stylist_id: 3,
      stylist_name: "Sofia Chen",
      bookings: 2,
      completed: 2,
      no_shows: 0,
      acknowledgement_rate: 100,
    },
    {
      stylist_id: 4,
      stylist_name: "Devon Brooks",
      bookings: 1,
      completed: 1,
      no_shows: 0,
      acknowledgement_rate: 100,
    },
  ],
};

export const DEMO_ANALYTICS_30D: AnalyticsSummary = {
  range_days: 30,
  start_date: "2026-11-22",
  end_date: "2026-12-21",
  bookings_total: 29,
  completed_count: 28,
  no_show_count: 1,
  cancellation_count: 1,
  no_show_rate: 3.4,
  estimated_revenue_cents: 374500,
  prev_bookings_total: 24,
  bookings_delta: 5,
  prev_no_show_rate: 5.0,
  no_show_rate_delta: -1.6,
  time_distribution: {
    morning: 12,
    afternoon: 14,
    evening: 3,
  },
  by_service: [
    {
      service_id: 2,
      service_name: "Balayage & Gloss",
      bookings: 5,
      completed: 5,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 120000,
    },
    {
      service_id: 5,
      service_name: "Keratin Smoothing",
      bookings: 4,
      completed: 4,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 112000,
    },
    {
      service_id: 1,
      service_name: "Signature Haircut",
      bookings: 8,
      completed: 8,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 68000,
    },
    {
      service_id: 6,
      service_name: "Express Root Touch-Up",
      bookings: 4,
      completed: 4,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 46000,
    },
    {
      service_id: 3,
      service_name: "Blowout & Style",
      bookings: 4,
      completed: 3,
      no_shows: 1,
      no_show_rate: 25.0,
      estimated_revenue_cents: 19500,
    },
    {
      service_id: 4,
      service_name: "Beard Trim & Hot Towel",
      bookings: 4,
      completed: 4,
      no_shows: 0,
      no_show_rate: 0,
      estimated_revenue_cents: 16000,
    },
  ],
  by_stylist: [
    {
      stylist_id: 1,
      stylist_name: "Elena Rostova",
      bookings: 8,
      completed: 8,
      no_shows: 0,
      acknowledgement_rate: 100,
    },
    {
      stylist_id: 2,
      stylist_name: "Marcus Vance",
      bookings: 8,
      completed: 8,
      no_shows: 0,
      acknowledgement_rate: 100,
    },
    {
      stylist_id: 3,
      stylist_name: "Sofia Chen",
      bookings: 7,
      completed: 6,
      no_shows: 1,
      acknowledgement_rate: 85.7,
    },
    {
      stylist_id: 4,
      stylist_name: "Devon Brooks",
      bookings: 6,
      completed: 6,
      no_shows: 0,
      acknowledgement_rate: 100,
    },
  ],
};

export const DEMO_AI_INSIGHTS: AIInsights = {
  executive_summary: [
    "Weekly revenue reached $910.00 across 7 confirmed appointments with a 0.0% no-show rate.",
    "High-ticket color & treatment services (Balayage & Gloss and Keratin Smoothing) generated 57% of weekly revenue.",
  ],
  anomalies: [],
  insights: [
    {
      title: "Strong Midday Utilization",
      explanation:
        "Bookings cluster smoothly between 10:00 AM and 4:00 PM EST, leaving evening hours available for express add-ons.",
      supporting_data: ["Morning: 3 bookings", "Afternoon: 4 bookings", "0 no-shows this week"],
      confidence: "high",
    },
    {
      title: "High Repeat Preference Consistency",
      explanation:
        "Voice call summaries capture stylists and service formulas automatically before arrival.",
      supporting_data: ["Maya Lin: Ammonia-free gloss", "Liam Carter: Taper neckline"],
      confidence: "medium",
    },
  ],
  recommendations: [
    {
      action: "Promote Express Root Touch-Up for afternoon walk-in openings via MIDWEEK10.",
      expected_impact: "+$230–$345 incremental weekly revenue",
      risk: "low",
      requires_owner_confirmation: true,
    },
  ],
  questions_for_owner: [
    "Should Devon Brooks open earlier Friday hours starting at 10:00 AM EST?",
  ],
};

export const DEMO_CUSTOMER_PRESETS = [
  { label: "Maya Lin", identity: "maya.lin@example.com" },
  { label: "Chloe Bennett", identity: "chloe.bennett@example.com" },
  { label: "Jordan Patel", identity: "+15550191008" },
] as const;

const _todayDemoDate = getDateInTimeZone(DEMO_SHOP_TIMEZONE);
const _yesterdayDemoDate = (() => {
  const [y, m, d] = _todayDemoDate.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d - 1));
  return prev.toISOString().slice(0, 10);
})();

const MAYA_PROFILE: CustomerProfile = {
  email: "maya.lin@example.com",
  phone: "+15550191001",
  name: "Maya Lin",
  preferred_stylist: "Elena Rostova",
  last_service: "Balayage & Gloss",
  last_stylist: "Elena Rostova",
  average_spend_cents: 24000,
  total_bookings: 4,
  total_spend_cents: 96000,
  last_booking_at: toUtcIsoFromShopDateTime(_todayDemoDate, "10:00", DEMO_SHOP_TIMEZONE),
  timeline: [
    {
      id: "demo-tl-maya-1",
      channel: "web_chat",
      timestamp_utc: toUtcIsoFromShopDateTime(_todayDemoDate, "10:00", DEMO_SHOP_TIMEZONE),
      title: "Balayage & Gloss · CONFIRMED",
      subtitle: "With Elena Rostova ($240.00)",
      status: "CONFIRMED",
      notes: "Warm caramel dimension, ammonia-free gloss",
    },
    {
      id: "demo-tl-maya-2",
      channel: "voice_ivr",
      timestamp_utc: toUtcIsoFromShopDateTime(_todayDemoDate, "09:15", DEMO_SHOP_TIMEZONE),
      title: "Voice IVR Call · Balayage & Gloss",
      subtitle: "With Elena Rostova · Call CA_DEMO_001",
      status: "confirmed",
      notes: "Requested warm caramel dimension; ammonia-free gloss.",
    },
    {
      id: "demo-tl-maya-3",
      channel: "web_chat",
      timestamp_utc: toUtcIsoFromShopDateTime(_yesterdayDemoDate, "14:00", DEMO_SHOP_TIMEZONE),
      title: "Blowout & Style · CONFIRMED",
      subtitle: "With Elena Rostova ($65.00)",
      status: "CONFIRMED",
      notes: "Finished with heat-protectant silk serum",
    },
  ],
};

const CHLOE_PROFILE: CustomerProfile = {
  email: "chloe.bennett@example.com",
  phone: "+15550191005",
  name: "Chloe Bennett",
  preferred_stylist: "Devon Brooks",
  last_service: "Express Root Touch-Up",
  last_stylist: "Devon Brooks",
  average_spend_cents: 11500,
  total_bookings: 3,
  total_spend_cents: 34500,
  last_booking_at: toUtcIsoFromShopDateTime(_todayDemoDate, "11:30", DEMO_SHOP_TIMEZONE),
  timeline: [
    {
      id: "demo-tl-chloe-1",
      channel: "web_chat",
      timestamp_utc: toUtcIsoFromShopDateTime(_todayDemoDate, "11:30", DEMO_SHOP_TIMEZONE),
      title: "Express Root Touch-Up · CONFIRMED",
      subtitle: "With Devon Brooks ($115.00)",
      status: "CONFIRMED",
      notes: "Neutral brown 4N blend",
    },
    {
      id: "demo-tl-chloe-2",
      channel: "voice_ivr",
      timestamp_utc: toUtcIsoFromShopDateTime(_yesterdayDemoDate, "16:40", DEMO_SHOP_TIMEZONE),
      title: "Voice IVR Call · Express Root Touch-Up",
      subtitle: "With Devon Brooks · Call CA_DEMO_004",
      status: "confirmed",
      notes: "Confirmed formula 4N root blend over phone IVR.",
    },
  ],
};

const JORDAN_PROFILE: CustomerProfile = {
  email: "jordan.patel@example.com",
  phone: "+15550191008",
  name: "Jordan Patel",
  preferred_stylist: "Sofia Chen",
  last_service: "Keratin Smoothing",
  last_stylist: "Sofia Chen",
  average_spend_cents: 17250,
  total_bookings: 2,
  total_spend_cents: 34500,
  last_booking_at: toUtcIsoFromShopDateTime(_yesterdayDemoDate, "15:00", DEMO_SHOP_TIMEZONE),
  timeline: [
    {
      id: "demo-tl-jordan-1",
      channel: "voice_ivr",
      timestamp_utc: toUtcIsoFromShopDateTime(_todayDemoDate, "09:50", DEMO_SHOP_TIMEZONE),
      title: "Voice IVR Call · Keratin Smoothing",
      subtitle: "With Sofia Chen · Call CA_DEMO_005",
      status: "follow_up",
      notes: "Asked about weekend availability with Sofia for touch-up.",
    },
    {
      id: "demo-tl-jordan-2",
      channel: "web_chat",
      timestamp_utc: toUtcIsoFromShopDateTime(_yesterdayDemoDate, "15:00", DEMO_SHOP_TIMEZONE),
      title: "Blowout & Style · CONFIRMED",
      subtitle: "With Sofia Chen ($65.00)",
      status: "CONFIRMED",
      notes: "Soft volume round-brush finish",
    },
  ],
};

const LIAM_PROFILE: CustomerProfile = {
  email: "liam.carter@example.com",
  phone: "+15550191002",
  name: "Liam Carter",
  preferred_stylist: "Marcus Vance",
  last_service: "Signature Haircut",
  last_stylist: "Marcus Vance",
  average_spend_cents: 8500,
  total_bookings: 3,
  total_spend_cents: 25500,
  last_booking_at: toUtcIsoFromShopDateTime(_todayDemoDate, "11:30", DEMO_SHOP_TIMEZONE),
  timeline: [
    {
      id: "demo-tl-liam-1",
      channel: "web_chat",
      timestamp_utc: toUtcIsoFromShopDateTime(_todayDemoDate, "11:30", DEMO_SHOP_TIMEZONE),
      title: "Signature Haircut · CONFIRMED",
      subtitle: "With Marcus Vance ($85.00)",
      status: "CONFIRMED",
      notes: "Textured scissor trim, clean taper neckline",
    },
    {
      id: "demo-tl-liam-2",
      channel: "voice_ivr",
      timestamp_utc: toUtcIsoFromShopDateTime(_todayDemoDate, "09:42", DEMO_SHOP_TIMEZONE),
      title: "Voice IVR Call · Signature Haircut",
      subtitle: "With Marcus Vance · Call CA_DEMO_002",
      status: "confirmed",
      notes: "Prefers scissor cut around the crown with light taper.",
    },
  ],
};

export const DEMO_CUSTOMERS: Record<string, CustomerProfile> = {
  "maya.lin@example.com": MAYA_PROFILE,
  "+15550191001": MAYA_PROFILE,
  "chloe.bennett@example.com": CHLOE_PROFILE,
  "+15550191005": CHLOE_PROFILE,
  "jordan.patel@example.com": JORDAN_PROFILE,
  "+15550191008": JORDAN_PROFILE,
  "liam.carter@example.com": LIAM_PROFILE,
  "+15550191002": LIAM_PROFILE,
};

export function buildDemoAuditLog(): AuditLogEvent[] {
  const today = getDateInTimeZone(DEMO_SHOP_TIMEZONE);
  return [
    {
      id: "demo-aud-1",
      timestamp_utc: toUtcIsoFromShopDateTime(today, "10:12", DEMO_SHOP_TIMEZONE),
      actor_type: "guest_chat",
      actor_label: "Chloe Bennett",
      action: "BOOKING_CONFIRMED",
      entity_type: "booking",
      entity_id: "demo-bk-3",
      summary: "Confirmed Express Root Touch-Up with Devon Brooks for Chloe Bennett",
    },
    {
      id: "demo-aud-2",
      timestamp_utc: toUtcIsoFromShopDateTime(today, "10:05", DEMO_SHOP_TIMEZONE),
      actor_type: "voice_ivr",
      actor_label: "Sofia Patel",
      action: "VOICE_CALL_LOGGED",
      entity_type: "call_summary",
      entity_id: "demo-call-3",
      summary: "Voice IVR: Keratin Smoothing with Sofia Chen (confirmed)",
    },
    {
      id: "demo-aud-3",
      timestamp_utc: toUtcIsoFromShopDateTime(today, "09:50", DEMO_SHOP_TIMEZONE),
      actor_type: "voice_ivr",
      actor_label: "Jordan Patel",
      action: "VOICE_CALL_LOGGED",
      entity_type: "call_summary",
      entity_id: "demo-call-5",
      summary: "Voice IVR: Keratin Smoothing with Sofia Chen (follow up)",
    },
    {
      id: "demo-aud-4",
      timestamp_utc: toUtcIsoFromShopDateTime(today, "09:42", DEMO_SHOP_TIMEZONE),
      actor_type: "voice_ivr",
      actor_label: "Liam Carter",
      action: "VOICE_CALL_LOGGED",
      entity_type: "call_summary",
      entity_id: "demo-call-2",
      summary: "Voice IVR: Signature Haircut with Marcus Vance (confirmed)",
    },
    {
      id: "demo-aud-5",
      timestamp_utc: toUtcIsoFromShopDateTime(today, "09:20", DEMO_SHOP_TIMEZONE),
      actor_type: "owner",
      actor_label: "Atelier Owner",
      action: "BOOKING_CANCELLED",
      entity_type: "booking",
      entity_id: "demo-bk-90",
      summary: "Cancelled Blowout & Style hold for guest request (rescheduled)",
    },
    {
      id: "demo-aud-6",
      timestamp_utc: toUtcIsoFromShopDateTime(today, "09:15", DEMO_SHOP_TIMEZONE),
      actor_type: "voice_ivr",
      actor_label: "Maya Lin",
      action: "VOICE_CALL_LOGGED",
      entity_type: "call_summary",
      entity_id: "demo-call-1",
      summary: "Voice IVR: Balayage & Gloss with Elena Rostova (confirmed)",
    },
    {
      id: "demo-aud-7",
      timestamp_utc: toUtcIsoFromShopDateTime(today, "08:30", DEMO_SHOP_TIMEZONE),
      actor_type: "staff_pin",
      actor_label: "Devon Brooks",
      action: "TIME_OFF_REQUESTED",
      entity_type: "time_off_request",
      entity_id: "901",
      summary: "Devon Brooks requested time off (4:00 PM–5:30 PM EST): Color inventory restock",
    },
  ];
}

export const DEMO_ASK_ANSWERS: { keywords: string[]; answer: string }[] = [
  {
    keywords: ["gloss", "ammonia", "maya", "balayage"],
    answer:
      "Maya Lin called at 9:15 AM EST requesting warm caramel dimension for her Balayage & Gloss with Elena Rostova at 10:00 AM EST and confirmed an ammonia-free gloss preference.",
  },
  {
    keywords: ["revenue", "sales", "earning", "how much"],
    answer:
      "Atelier Hair Studio has generated $910.00 across 7 bookings over the last 7 days ($3,745.00 across 29 bookings over the last 30 days) with 0.0% weekly no-shows.",
  },
  {
    keywords: ["sofia", "keratin", "liam", "today", "schedule"],
    answer:
      "Today's EST schedule includes Maya Lin with Elena Rostova (10:00 AM–12:30 PM), Liam Carter with Marcus Vance (11:30 AM–12:30 PM), Chloe Bennett with Devon Brooks (11:30 AM–12:45 PM), Sofia Patel with Sofia Chen (2:00 PM–4:00 PM), and Noah Alvarez with Marcus Vance (2:00 PM–2:30 PM).",
  },
];
