"""
Shared OpenAI quota/auth classification and deterministic fallbacks.

Ensures analytics insights, owner chat, guest chat, and RAG Ask endpoints
degrade gracefully when OpenAI API keys are missing, rate-limited, or out of
credits without leaking upstream error payloads, billing URLs, or error codes.
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

try:
    from openai import AuthenticationError, PermissionDeniedError, RateLimitError
except Exception:  # pragma: no cover - defensive import if SDK layout shifts
    AuthenticationError = ()  # type: ignore[misc,assignment]
    PermissionDeniedError = ()  # type: ignore[misc,assignment]
    RateLimitError = ()  # type: ignore[misc,assignment]

import httpx

OPENAI_UNAVAILABLE_OWNER_REPLY = (
    "Live AI assistant responses are temporarily paused because language model "
    "credits are unavailable. You can still run quick commands like "
    '"show services", "list stylists", "show promos", or "today\'s schedule", '
    "or manage everything directly from the dashboard tabs."
)

OPENAI_UNAVAILABLE_GUEST_BOOKING_REPLY = (
    "Our conversational assistant is temporarily in guided booking mode. "
    "Pick a service, date, or time slot below to continue your reservation."
)

OPENAI_UNAVAILABLE_ASK_REPLY = (
    "AI search is temporarily unavailable while language model credits are "
    "replenished. Please review Call Summaries or Analytics directly in the "
    "dashboard."
)

_QUOTA_AUTH_SUBSTRINGS = (
    "insufficient_quota",
    "credit_balance_exhausted",
    "billing_hard_limit_reached",
    "quota_exceeded",
    "exceeded your current quota",
    "rate_limit_exceeded",
    "invalid_api_key",
    "incorrect api key",
    "account_deactivated",
    "billing_not_active",
    "check your plan and billing",
)

_OPENAI_HTTP_STATUSES = {401, 402, 403, 429}


def is_openai_quota_or_auth_error(exc: BaseException) -> bool:
    """Return True when exc represents an OpenAI quota, billing, rate-limit, or auth error."""
    seen: set[int] = set()
    stack: list[BaseException] = [exc]

    while stack:
        current = stack.pop()
        obj_id = id(current)
        if obj_id in seen:
            continue
        seen.add(obj_id)

        if AuthenticationError and isinstance(current, AuthenticationError):
            return True
        if PermissionDeniedError and isinstance(current, PermissionDeniedError):
            return True
        if RateLimitError and isinstance(current, RateLimitError):
            return True

        cls_name = type(current).__name__
        if cls_name in {"AuthenticationError", "PermissionDeniedError", "RateLimitError"}:
            return True

        if isinstance(current, httpx.HTTPStatusError):
            if current.response is not None and current.response.status_code in _OPENAI_HTTP_STATUSES:
                return True

        status_code = getattr(current, "status_code", None)
        if isinstance(status_code, int) and status_code in _OPENAI_HTTP_STATUSES:
            return True

        parts = [
            str(current),
            str(getattr(current, "code", "") or ""),
            str(getattr(current, "body", "") or ""),
        ]
        if isinstance(current, httpx.HTTPStatusError) and current.response is not None:
            try:
                parts.append(current.response.text or "")
            except Exception:
                pass

        haystack = " ".join(parts).lower()
        if any(marker in haystack for marker in _QUOTA_AUTH_SUBSTRINGS):
            return True

        cause = getattr(current, "__cause__", None)
        context = getattr(current, "__context__", None)
        if cause is not None:
            stack.append(cause)
        if context is not None:
            stack.append(context)

    return False


def _metric_int(item: dict[str, Any], *keys: str) -> int:
    for key in keys:
        if item.get(key) is not None:
            return int(item[key])
    return 0


def build_deterministic_analytics_insights(
    analytics: dict[str, Any] | None,
    db_summary: dict[str, Any] | None = None,
    period: str = "last 7 days",
) -> dict[str, Any]:
    """Build deterministic owner insights from aggregated shop metrics matching AIInsightsResponse."""
    data = dict(analytics or {})
    summary = dict(db_summary or {})

    range_days = data.get("range_days")
    active_period = f"last {int(range_days)} days" if isinstance(range_days, (int, float)) else period

    bookings_total = int(
        data.get("bookings_total")
        if data.get("bookings_total") is not None
        else summary.get("total_bookings", 0)
    )
    completed_count = int(
        data.get("completed_count")
        if data.get("completed_count") is not None
        else summary.get("confirmed_bookings", 0)
    )
    no_show_count = int(data.get("no_show_count") or 0)
    revenue_cents = int(
        data.get("estimated_revenue_cents")
        if data.get("estimated_revenue_cents") is not None
        else summary.get("total_revenue_cents", 0)
    )
    revenue_dollars = revenue_cents / 100.0
    no_show_rate = float(data.get("no_show_rate") or 0.0)
    bookings_delta = data.get("bookings_delta")

    by_service = [
        item for item in (data.get("by_service") or []) if isinstance(item, dict)
    ]
    by_stylist = [
        item for item in (data.get("by_stylist") or []) if isinstance(item, dict)
    ]
    time_dist = data.get("time_distribution") or {}

    top_service = (
        max(
            by_service,
            key=lambda s: (
                _metric_int(s, "estimated_revenue_cents", "revenue_cents"),
                _metric_int(s, "bookings", "count"),
            ),
        )
        if by_service
        else None
    )
    top_stylist = (
        max(
            by_stylist,
            key=lambda s: (
                _metric_int(s, "bookings", "count"),
                _metric_int(s, "completed"),
            ),
        )
        if by_stylist
        else None
    )

    executive_summary = [
        (
            f"Recorded {bookings_total} booking(s) ({completed_count} completed, "
            f"{no_show_count} no-show) over the {active_period}, totaling "
            f"${revenue_dollars:,.2f} in estimated revenue."
        )
    ]
    if top_service:
        svc_count = _metric_int(top_service, "bookings", "count")
        svc_rev = _metric_int(top_service, "estimated_revenue_cents", "revenue_cents") / 100.0
        executive_summary.append(
            f"Top service was {top_service.get('service_name', 'Service')} "
            f"with {svc_count} booking(s) (${svc_rev:,.2f})."
        )
    if bookings_delta is not None:
        delta_pct = float(bookings_delta)
        direction_word = "up" if delta_pct >= 0 else "down"
        executive_summary.append(
            f"Booking volume is {direction_word} {abs(delta_pct):.1f}% versus the prior window."
        )

    anomalies: list[dict[str, Any]] = []
    if bookings_total > 0 and (no_show_rate >= 10.0 or no_show_count >= 3):
        anomalies.append(
            {
                "metric": "no_show_rate",
                "direction": "increase",
                "value": f"{no_show_rate:.1f}%",
                "likely_causes": [
                    f"{no_show_count} missed appointment(s) out of {bookings_total} total bookings"
                ],
                "confidence": "high",
            }
        )
    if bookings_delta is not None and float(bookings_delta) <= -20.0:
        anomalies.append(
            {
                "metric": "bookings_total",
                "direction": "decrease",
                "value": f"{float(bookings_delta):.1f}%",
                "likely_causes": [
                    "Lower booking demand compared with the previous reporting window"
                ],
                "confidence": "high",
            }
        )

    insights: list[dict[str, Any]] = []
    if top_service:
        svc_count = _metric_int(top_service, "bookings", "count")
        svc_rev = _metric_int(top_service, "estimated_revenue_cents", "revenue_cents") / 100.0
        share = (svc_count / bookings_total * 100.0) if bookings_total else 0.0
        insights.append(
            {
                "title": f"{top_service.get('service_name', 'Top service')} leads demand",
                "explanation": (
                    f"Represented {share:.0f}% of bookings and generated "
                    f"${svc_rev:,.2f} during the {active_period}."
                ),
                "supporting_data": [
                    f"Bookings: {svc_count}",
                    f"Estimated revenue: ${svc_rev:,.2f}",
                ],
                "confidence": "high",
            }
        )

    if top_stylist:
        st_count = _metric_int(top_stylist, "bookings", "count")
        st_completed = _metric_int(top_stylist, "completed")
        ack_rate = float(top_stylist.get("acknowledgement_rate") or 0.0)
        insights.append(
            {
                "title": f"{top_stylist.get('stylist_name', 'Top stylist')} carries highest utilization",
                "explanation": (
                    f"Handled {st_count} booking(s) ({st_completed} completed, "
                    f"{ack_rate:.0f}% acknowledgement rate)."
                ),
                "supporting_data": [
                    f"Bookings: {st_count}",
                    f"Completed: {st_completed}",
                ],
                "confidence": "high",
            }
        )

    if isinstance(time_dist, dict) and time_dist:
        bucket_counts = {
            str(k): int(v)
            for k, v in time_dist.items()
            if isinstance(v, (int, float))
        }
        if bucket_counts:
            peak_bucket, peak_val = max(bucket_counts.items(), key=lambda kv: kv[1])
            if peak_val > 0:
                insights.append(
                    {
                        "title": "Peak scheduling window identified",
                        "explanation": (
                            f"The highest booking concentration occurred in the {peak_bucket} "
                            f"window with {peak_val} booking(s)."
                        ),
                        "supporting_data": [f"{peak_bucket}: {peak_val} bookings"],
                        "confidence": "medium",
                    }
                )

    recommendations: list[dict[str, Any]] = []
    if no_show_count > 0:
        recommendations.append(
            {
                "action": "Send automated SMS confirmations 24 hours before appointments",
                "expected_impact": "Reduces avoidable missed appointments and late cancellations",
                "risk": "low",
                "requires_owner_confirmation": True,
            }
        )
    if bookings_total == 0:
        recommendations.append(
            {
                "action": "Launch a first-visit AT_CHAT_START welcome promotion",
                "expected_impact": "Boosts conversion for first-time chat and web visitors",
                "risk": "low",
                "requires_owner_confirmation": True,
            }
        )
    else:
        recommendations.append(
            {
                "action": "Promote a mid-week add-on combo on off-peak hours",
                "expected_impact": "Increases average ticket size during slower windows",
                "risk": "low",
                "requires_owner_confirmation": True,
            }
        )

    questions_for_owner = [
        "Would you like to target off-peak weekday hours with a time-boxed discount?",
        "Should high-demand stylists open additional buffer slots this week?",
    ]

    return {
        "executive_summary": executive_summary,
        "anomalies": anomalies,
        "insights": insights,
        "recommendations": recommendations,
        "questions_for_owner": questions_for_owner,
        "source": "deterministic",
    }


def classify_owner_deterministic_intent(
    messages: list[Any],
    *,
    timezone_name: str = "America/Phoenix",
) -> tuple[str, dict[str, Any] | None]:
    """
    Classify read-only owner intents deterministically when LLM access is unavailable.

    Returns ("__schedule__", {"date": "YYYY-MM-DD"}) when schedule lookup is requested so the
    caller can query the shop-scoped schedule directly, or a ready (reply, action) pair.
    """
    last_text = ""
    for msg in reversed(messages):
        role = getattr(msg, "role", None) or (msg.get("role") if isinstance(msg, dict) else None)
        content = getattr(msg, "content", None) or (
            msg.get("content") if isinstance(msg, dict) else ""
        )
        if role == "user" and content:
            last_text = str(content).strip()
            break
        if not last_text and content:
            last_text = str(content).strip()

    lowered = last_text.lower()
    if any(w in lowered for w in ("service", "services", "menu", "price list", "pricing")):
        return "Here are your current services.", {"type": "list_services", "params": {}}

    if any(w in lowered for w in ("stylist", "stylists", "staff", "team", "barber", "barbers")):
        return "Here are your active stylists.", {"type": "list_stylists", "params": {}}

    if any(w in lowered for w in ("promo", "promos", "promotion", "promotions", "discount", "discounts")):
        return "Here are your active promotions.", {"type": "list_promos", "params": {}}

    if any(w in lowered for w in ("schedule", "today", "appointment", "appointments", "bookings")):
        date_match = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", lowered)
        if date_match:
            target_date = date_match.group(1)
        else:
            try:
                tz = ZoneInfo(timezone_name)
            except Exception:
                tz = ZoneInfo("UTC")
            target_date = datetime.now(tz).strftime("%Y-%m-%d")
        return "__schedule__", {"date": target_date}

    email_match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", last_text)
    if email_match and any(w in lowered for w in ("customer", "client", "history", "profile")):
        return "Here is the customer profile.", {
            "type": "get_customer_profile",
            "params": {"email": email_match.group(0).lower()},
        }

    return OPENAI_UNAVAILABLE_OWNER_REPLY, None
