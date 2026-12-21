/**
 * Timezone utilities for formatting and computing booking timestamps strictly
 * in the active shop's IANA timezone (e.g., "America/New_York"), independent
 * of the viewer's browser timezone.
 */

export const DEFAULT_SHOP_TIMEZONE = "America/New_York";

/** Validate an IANA timezone name with safe fallback to America/New_York. */
export function normalizeTimeZone(timeZone?: string | null): string {
  const candidate = (timeZone || "").trim() || DEFAULT_SHOP_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_SHOP_TIMEZONE;
  }
}

/**
 * Compute offset in minutes ahead of UTC (matches backend `tz_offset_minutes`,
 * e.g., -300 for EST / -240 for EDT) for an IANA timezone on a given YYYY-MM-DD.
 */
export function getTimeZoneOffsetMinutes(
  timeZone?: string | null,
  dateStr?: string
): number {
  const tz = normalizeTimeZone(timeZone);
  const envOverride = process.env.NEXT_PUBLIC_TZ_OFFSET_MINUTES;
  if (envOverride && !Number.isNaN(Number(envOverride))) {
    return Number(envOverride);
  }

  let refDate: Date;
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [yyyy, mm, dd] = dateStr.split("-").map(Number);
    refDate = new Date(Date.UTC(yyyy, mm - 1, dd, 12, 0, 0));
  } else {
    refDate = new Date();
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(refDate);

  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number(part.value);
    }
  }
  const asUtcMs = Date.UTC(
    map.year,
    (map.month || 1) - 1,
    map.day || 1,
    map.hour || 0,
    map.minute || 0,
    map.second || 0
  );
  return Math.round((asUtcMs - refDate.getTime()) / 60000);
}

/** Return YYYY-MM-DD for a Date in the specified IANA timezone. */
export function getDateInTimeZone(
  timeZone?: string | null,
  date: Date = new Date()
): string {
  const tz = normalizeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  return `${map.year}-${map.month}-${map.day}`;
}

/** Calendar-safe day arithmetic on YYYY-MM-DD strings without local TZ drift. */
export function addDaysToDateString(dateStr: string, deltaDays: number): string {
  const [yyyy, mm, dd] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(yyyy, (mm || 1) - 1, (dd || 1) + deltaDays, 12, 0, 0));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Extract hour (0-23) and minute (0-59) in the shop's IANA timezone. */
export function getHourMinuteInTimeZone(
  isoOrDate: string | Date,
  timeZone?: string | null
): { hour: number; minute: number; hhmm: string } {
  const tz = normalizeTimeZone(timeZone);
  const dt = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(dt);
  let hour = 0;
  let minute = 0;
  for (const part of parts) {
    if (part.type === "hour") hour = Number(part.value) % 24;
    if (part.type === "minute") minute = Number(part.value);
  }
  return {
    hour,
    minute,
    hhmm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

/** Format an ISO timestamp or HH:MM time as e.g. "10:00 AM" in shop timezone. */
export function formatTimeInTimeZone(
  isoOrDate: string | Date,
  timeZone?: string | null
): string {
  const tz = normalizeTimeZone(timeZone);
  const dt = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Format a YYYY-MM-DD date string or ISO timestamp in the shop timezone without
 * off-by-one shifts from midnight UTC parsing.
 */
export function formatDateInTimeZone(
  dateStrOrIso: string,
  timeZone?: string | null,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
  }
): string {
  if (!dateStrOrIso) return "";
  const tz = normalizeTimeZone(timeZone);
  let dt: Date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStrOrIso)) {
    const [yyyy, mm, dd] = dateStrOrIso.split("-").map(Number);
    dt = new Date(Date.UTC(yyyy, mm - 1, dd, 12, 0, 0));
  } else {
    dt = new Date(dateStrOrIso);
  }
  if (Number.isNaN(dt.getTime())) return dateStrOrIso;
  return dt.toLocaleDateString("en-US", { ...options, timeZone: tz });
}

/** Format an ISO timestamp into date + time in the shop timezone. */
export function formatDateTimeInTimeZone(
  iso: string,
  timeZone?: string | null
): string {
  const tz = normalizeTimeZone(timeZone);
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleString("en-US", {
    timeZone: tz,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Convert a shop-local YYYY-MM-DD + HH:MM into an exact UTC ISO string. */
export function toUtcIsoFromShopDateTime(
  dateStr: string,
  timeStr: string,
  timeZone?: string | null
): string {
  const [yyyy, mm, dd] = dateStr.split("-").map(Number);
  const [hh, min] = timeStr.slice(0, 5).split(":").map(Number);
  const offsetMinutes = getTimeZoneOffsetMinutes(timeZone, dateStr);
  const utcMs =
    Date.UTC(yyyy, (mm || 1) - 1, dd || 1, hh || 0, min || 0, 0) -
    offsetMinutes * 60000;
  return new Date(utcMs).toISOString();
}

/** Short timezone display label (e.g., "EST", "EDT", or "MST"). */
export function getTimeZoneShortLabel(
  timeZone?: string | null,
  date: Date = new Date()
): string {
  const tz = normalizeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    timeZoneName: "short",
  }).formatToParts(date);
  return parts.find((p) => p.type === "timeZoneName")?.value || tz.replace("_", " ");
}
