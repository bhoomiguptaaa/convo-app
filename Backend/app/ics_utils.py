"""
RFC 5545 iCalendar (.ics) generation utilities.

Handles UTC timestamp normalization, RFC 5545 TEXT escaping (including CR/LF
stripping to prevent property injection), 75-octet line folding, and safe
filename sanitization for Content-Disposition headers.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone


def format_utc_timestamp(value: datetime) -> str:
    """Format a datetime as an RFC 5545 UTC timestamp (YYYYMMDDTHHMMSSZ)."""
    if value.tzinfo is None:
        utc_value = value.replace(tzinfo=timezone.utc)
    else:
        utc_value = value.astimezone(timezone.utc)
    return utc_value.strftime("%Y%m%dT%H%M%SZ")


def escape_ical_text(value: str) -> str:
    """
    Escape text per RFC 5545 Section 3.3.11 and neutralize CR/LF property injection.

    Order matters: normalize CRLF/CR first, escape backslashes before inserting
    escape sequences for semicolons, commas, and newlines.
    """
    normalized = value.replace("\r\n", "\n").replace("\r", "\n")
    return (
        normalized.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\n", "\\n")
    )


def sanitize_ics_uid(uid: str) -> str:
    """Remove CR/LF and whitespace from an iCalendar UID value."""
    return re.sub(r"[\r\n\s]+", "", uid.strip())


def sanitize_ics_filename(filename: str) -> str:
    """Sanitize a .ics download filename to prevent header injection."""
    cleaned = re.sub(r'[\r\n"/\\]+', "-", filename.strip())
    return cleaned or "appointment.ics"


def fold_ical_line(line: str, max_octets: int = 75) -> str:
    """
    Fold long iCalendar content lines at <=75 UTF-8 octets per RFC 5545 Section 3.1.

    Continuation lines begin with a single space (" "). Multi-byte UTF-8
    characters are never split across fold boundaries.
    """
    raw = line.encode("utf-8")
    if len(raw) <= max_octets:
        return line

    chunks: list[str] = []
    current = bytearray()
    current_limit = max_octets

    for ch in line:
        ch_bytes = ch.encode("utf-8")
        if len(current) + len(ch_bytes) > current_limit and current:
            chunks.append(current.decode("utf-8"))
            current = bytearray(b" ")
            current_limit = max_octets
        current.extend(ch_bytes)

    if current:
        chunks.append(current.decode("utf-8"))
    return "\r\n".join(chunks)


def build_ics_event(
    uid: str,
    start_at: datetime,
    end_at: datetime,
    summary: str,
    description: str,
    location: str,
    *,
    dtstamp: datetime | None = None,
    status: str = "CONFIRMED",
    prodid: str = "-//Convo Salon//Booking//EN",
) -> str:
    """Build a compliant RFC 5545 VCALENDAR payload containing one VEVENT."""
    stamp_dt = dtstamp or datetime.now(timezone.utc)
    safe_uid = sanitize_ics_uid(uid)
    safe_status = re.sub(r"[^A-Z_-]+", "", (status or "CONFIRMED").upper()) or "CONFIRMED"
    safe_prodid = re.sub(r"[\r\n]+", " ", prodid).strip()

    raw_lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        f"PRODID:{safe_prodid}",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:{safe_uid}",
        f"DTSTAMP:{format_utc_timestamp(stamp_dt)}",
        f"DTSTART:{format_utc_timestamp(start_at)}",
        f"DTEND:{format_utc_timestamp(end_at)}",
        f"SUMMARY:{escape_ical_text(summary)}",
        f"DESCRIPTION:{escape_ical_text(description)}",
        f"LOCATION:{escape_ical_text(location)}",
        f"STATUS:{safe_status}",
        "END:VEVENT",
        "END:VCALENDAR",
    ]
    folded_lines = [fold_ical_line(line) for line in raw_lines]
    return "\r\n".join(folded_lines) + "\r\n"
