"""
Email helpers and Resend delivery with strict HTML escaping, safe URL
validation, and CR/LF header injection protection.
"""

from __future__ import annotations

import base64
import html as html_lib
import logging
import re
from typing import Any
from urllib.parse import quote as url_quote, urlsplit

import httpx

from .core.config import get_settings

logger = logging.getLogger(__name__)

_HEADER_CONTROL_RE = re.compile(r"[\r\n\x00\u0085\u2028\u2029]+")
_ALLOWED_URL_SCHEMES = {"http", "https"}


def escape_html(value: object) -> str:
    """Escape text cleanly for safe interpolation inside HTML tags and attributes."""
    if value is None:
        return ""
    return html_lib.escape(str(value), quote=True)


def sanitize_email_header(value: object) -> str:
    """Collapse CR/LF/NUL and Unicode line separators from single-line email headers."""
    if value is None:
        return ""
    return _HEADER_CONTROL_RE.sub(" ", str(value)).strip()


def validate_email_address_header(value: object, field_name: str = "email") -> str:
    """Reject email address headers containing CR/LF/NUL control characters."""
    if not isinstance(value, str):
        raise ValueError(f"Invalid {field_name}: expected string")
    if _HEADER_CONTROL_RE.search(value):
        raise ValueError(f"Invalid {field_name}: contains CR/LF or control characters")
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"Invalid {field_name}: empty value")
    return cleaned


def sanitize_http_url(url: object) -> str:
    """Allow only absolute http/https URLs without CR/LF/NUL control characters."""
    if not isinstance(url, str):
        return ""
    cleaned = url.strip()
    if not cleaned or _HEADER_CONTROL_RE.search(cleaned):
        return ""
    parsed = urlsplit(cleaned)
    if parsed.scheme.lower() not in _ALLOWED_URL_SCHEMES or not parsed.netloc:
        return ""
    return cleaned


def build_salon_confirmation_email_html(
    *,
    customer_name: str,
    service_label: str,
    stylist_name: str,
    start_at_utc: object,
    end_at_utc: object,
    location: str,
    total_cents: int,
    public_api_base: str,
    booking_id: object,
) -> str:
    """Build an HTML salon booking confirmation email with all interpolated fields escaped."""
    safe_base = sanitize_http_url(public_api_base).rstrip("/")
    invite_link_html = ""
    if safe_base:
        raw_invite_url = f"{safe_base}/bookings/{url_quote(str(booking_id), safe='')}/invite"
        safe_invite_url = sanitize_http_url(raw_invite_url)
        if safe_invite_url:
            invite_link_html = (
                f'<p><a href="{escape_html(safe_invite_url)}">Download calendar invite</a></p>'
            )

    return f"""
                <p>Hi {escape_html(customer_name)},</p>
                <p>Your booking is confirmed.</p>
                <ul>
                  <li><strong>Service:</strong> {escape_html(service_label)}</li>
                  <li><strong>Stylist:</strong> {escape_html(stylist_name)}</li>
                  <li><strong>Start:</strong> {escape_html(start_at_utc)} UTC</li>
                  <li><strong>End:</strong> {escape_html(end_at_utc)} UTC</li>
                  <li><strong>Location:</strong> {escape_html(location)}</li>
                  <li><strong>Total:</strong> ${total_cents / 100:.2f}</li>
                </ul>
                {invite_link_html}
            """


async def send_html_email(
    *,
    to_email: str,
    subject: str,
    html: str,
    attachments: list[dict[str, Any]] | None = None,
    from_email: str | None = None,
    api_key: str | None = None,
) -> bool:
    """Send an HTML email via Resend after validating address headers and stripping CR/LF."""
    settings = get_settings()
    resolved_api_key = api_key if api_key is not None else settings.resend_api_key
    resolved_from = from_email if from_email is not None else settings.resend_from

    if not resolved_api_key or not resolved_from:
        logger.warning("Resend is not configured; skipping email send.")
        return False

    safe_from = validate_email_address_header(resolved_from, "resend_from")
    safe_to = validate_email_address_header(to_email, "to_email")
    safe_subject = sanitize_email_header(subject)

    payload: dict[str, Any] = {
        "from": safe_from,
        "to": safe_to,
        "subject": safe_subject,
        "html": html,
    }
    if attachments:
        payload["attachments"] = [
            {
                **att,
                "filename": sanitize_email_header(att.get("filename", "")),
            }
            for att in attachments
        ]

    headers = {
        "Authorization": f"Bearer {resolved_api_key}",
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post("https://api.resend.com/emails", json=payload, headers=headers)
        response.raise_for_status()
    return True


async def send_booking_email_with_ics(
    to_email: str,
    subject: str,
    html: str,
    ics_filename: str,
    ics_text: str,
) -> None:
    attachment_content = base64.b64encode(ics_text.encode("utf-8")).decode("ascii")
    await send_html_email(
        to_email=to_email,
        subject=subject,
        html=html,
        attachments=[
            {
                "filename": ics_filename,
                "content": attachment_content,
                "content_type": "text/calendar; charset=utf-8",
            }
        ],
    )
