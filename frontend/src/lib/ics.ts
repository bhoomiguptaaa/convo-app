/**
 * Client-side RFC 5545 iCalendar (.ics) builder & downloader.
 * Used for read-only `/demo/owner` bookings (no backend DB rows) and as
 * a zero-network fallback in guest booking summaries.
 */

import { toUtcIsoFromShopDateTime } from "@/lib/timezone";

export interface CalendarInviteInput {
  uid: string;
  startUtc: Date;
  endUtc: Date;
  summary: string;
  description: string;
  location: string;
  status?: "CONFIRMED" | "TENTATIVE";
  dtstamp?: Date;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Format a Date as RFC 5545 UTC timestamp: YYYYMMDDTHHMMSSZ */
export function formatUtcTimestamp(date: Date): string {
  return (
    date.getUTCFullYear() +
    pad2(date.getUTCMonth() + 1) +
    pad2(date.getUTCDate()) +
    "T" +
    pad2(date.getUTCHours()) +
    pad2(date.getUTCMinutes()) +
    pad2(date.getUTCSeconds()) +
    "Z"
  );
}

/**
 * Escape TEXT values per RFC 5545 Section 3.3.11 and neutralize CR/LF injection.
 */
export function escapeIcalText(value: string): string {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

/** Strip CR/LF and whitespace from iCalendar UID values. */
export function sanitizeIcsUid(uid: string): string {
  return String(uid || "booking")
    .trim()
    .replace(/[\r\n\s]+/g, "");
}

/** Sanitize download filenames to strip path separators, quotes, and newlines. */
export function sanitizeIcsFilename(filename: string): string {
  const cleaned = String(filename || "")
    .trim()
    .replace(/[\r\n"/\\]+/g, "-");
  return cleaned || "appointment.ics";
}

/** Fold iCalendar content lines to <=75 UTF-8 octets per RFC 5545 Section 3.1. */
export function foldIcalLine(line: string, maxOctets = 75): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= maxOctets) {
    return line;
  }

  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > maxOctets && current.length > 0) {
      chunks.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.join("\r\n");
}

/** Build a compliant RFC 5545 VCALENDAR string with CRLF line endings. */
export function buildIcsContent(event: CalendarInviteInput): string {
  const stamp = event.dtstamp ?? new Date();
  const status = event.status === "TENTATIVE" ? "TENTATIVE" : "CONFIRMED";
  const rawLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Convo Salon//Booking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${sanitizeIcsUid(event.uid)}`,
    `DTSTAMP:${formatUtcTimestamp(stamp)}`,
    `DTSTART:${formatUtcTimestamp(event.startUtc)}`,
    `DTEND:${formatUtcTimestamp(event.endUtc)}`,
    `SUMMARY:${escapeIcalText(event.summary)}`,
    `DESCRIPTION:${escapeIcalText(event.description)}`,
    `LOCATION:${escapeIcalText(event.location)}`,
    `STATUS:${status}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${rawLines.map((line) => foldIcalLine(line)).join("\r\n")}\r\n`;
}

/**
 * Parse either an ISO datetime string OR a shop-local date + time string
 * ("10:00 AM" / "14:30") into a UTC Date object.
 */
export function parseBookingDateTime(
  value: string,
  shopDate: string,
  shopTimeZone: string
): Date {
  const trimmed = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  const amPmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  let hhmm = "09:00";
  if (amPmMatch) {
    let hour = Number(amPmMatch[1]);
    const minute = Number(amPmMatch[2]);
    const meridiem = amPmMatch[3].toUpperCase();
    if (meridiem === "PM" && hour < 12) hour += 12;
    if (meridiem === "AM" && hour === 12) hour = 0;
    hhmm = `${pad2(hour)}:${pad2(minute)}`;
  } else {
    const h24Match = trimmed.match(/^(\d{1,2}):(\d{2})/);
    if (h24Match) {
      hhmm = `${pad2(Number(h24Match[1]))}:${pad2(Number(h24Match[2]))}`;
    }
  }

  const iso = toUtcIsoFromShopDateTime(shopDate, hhmm, shopTimeZone);
  return new Date(iso);
}

/** Trigger a client-side .ics download without extra backend requests. */
export function downloadIcsFile(filename: string, content: string): void {
  const safeName = sanitizeIcsFilename(filename);
  const finalName = safeName.endsWith(".ics") ? safeName : `${safeName}.ics`;
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = finalName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
