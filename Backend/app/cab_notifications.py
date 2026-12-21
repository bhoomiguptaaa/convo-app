"""
Cab Notifications Module

Handles notifications to cab owners when new bookings are created.
Uses the existing email infrastructure (Resend).

This module is called asynchronously from the booking creation flow.
Failures are logged but do not block booking creation.
"""

import logging
from typing import Optional
from urllib.parse import quote as url_quote

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .cab_models import CabBooking, CabOwner
from .models import Shop
from .core.config import get_settings
from .emailer import (
    escape_html,
    sanitize_email_header,
    sanitize_http_url,
    send_html_email,
)

logger = logging.getLogger(__name__)
settings = get_settings()


def _build_safe_dashboard_url(public_api_base: object, shop_slug: object, booking_id: object) -> str:
    """Build and validate the owner dashboard URL for a cab booking request."""
    safe_base = sanitize_http_url(public_api_base).rstrip("/")
    if not safe_base:
        return ""
    safe_slug = url_quote(str(shop_slug), safe="")
    safe_booking_id = url_quote(str(booking_id), safe="")
    return sanitize_http_url(f"{safe_base}/s/{safe_slug}/owner/cab/requests/{safe_booking_id}")


def build_owner_new_booking_html(
    booking: CabBooking,
    shop: Shop,
    public_api_base: object,
) -> str:
    """Build HTML body for owner new-cab-booking notification with all dynamic values escaped."""
    vehicle_label = booking.vehicle_type.value if hasattr(booking.vehicle_type, "value") else booking.vehicle_type
    pickup_time_str = booking.pickup_time.strftime("%B %d, %Y at %I:%M %p")

    flight_html = (
        f"<p><strong>Flight:</strong> {escape_html(booking.flight_number)}</p>"
        if booking.flight_number
        else ""
    )
    passengers_html = (
        f"<p><strong>Passengers:</strong> {escape_html(booking.passengers)}</p>"
        if booking.passengers
        else ""
    )

    customer_section = ""
    if booking.customer_name or booking.customer_email or booking.customer_phone:
        name_html = (
            f"<p><strong>Name:</strong> {escape_html(booking.customer_name)}</p>"
            if booking.customer_name
            else ""
        )
        email_html = (
            f"<p><strong>Email:</strong> {escape_html(booking.customer_email)}</p>"
            if booking.customer_email
            else ""
        )
        phone_html = (
            f"<p><strong>Phone:</strong> {escape_html(booking.customer_phone)}</p>"
            if booking.customer_phone
            else ""
        )
        customer_section = f"""
            <div style="background: #fff3e0; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <h3 style="margin-top: 0;">Customer Info</h3>
                {name_html}
                {email_html}
                {phone_html}
            </div>
        """

    dashboard_url = _build_safe_dashboard_url(public_api_base, shop.slug, booking.id)
    dashboard_link_html = (
        f'<a href="{escape_html(dashboard_url)}" '
        f'style="display: inline-block; background: #1a73e8; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px;">'
        f"View Booking Request</a>"
        if dashboard_url
        else ""
    )

    return f"""
        <html>
        <body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #1a73e8;">New Cab Booking Request</h2>
            
            <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <h3 style="margin-top: 0;">Trip Details</h3>
                <p><strong>From:</strong> {escape_html(booking.pickup_text)}</p>
                <p><strong>To:</strong> {escape_html(booking.drop_text)}</p>
                <p><strong>Pickup Time:</strong> {escape_html(pickup_time_str)}</p>
                <p><strong>Vehicle:</strong> {escape_html(vehicle_label)}</p>
                {flight_html}
                {passengers_html}
            </div>
            
            <div style="background: #e8f5e9; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <h3 style="margin-top: 0;">Pricing</h3>
                <p><strong>Distance:</strong> {escape_html(booking.distance_miles)} miles</p>
                <p><strong>Duration:</strong> ~{escape_html(booking.duration_minutes)} minutes</p>
                <p><strong>Estimated Fare:</strong> <span style="font-size: 1.5em; color: #2e7d32;">${escape_html(booking.final_price)}</span></p>
            </div>
            
            {customer_section}
            
            <div style="margin: 30px 0;">
                <p>Please review this booking request in your owner dashboard.</p>
                {dashboard_link_html}
            </div>
            
            <p style="color: #666; font-size: 12px; margin-top: 40px;">
                This is an automated notification from Convo AI Cab Services.
            </p>
        </body>
        </html>
        """


def build_customer_booking_confirmed_html(booking: CabBooking, shop: Shop) -> str:
    """Build HTML body for customer cab booking confirmation with all dynamic values escaped."""
    vehicle_label = booking.vehicle_type.value if hasattr(booking.vehicle_type, "value") else booking.vehicle_type
    pickup_time_str = booking.pickup_time.strftime("%B %d, %Y at %I:%M %p")
    greeting = f" {escape_html(booking.customer_name)}" if booking.customer_name else ""
    flight_html = (
        f"<p><strong>Flight:</strong> {escape_html(booking.flight_number)}</p>"
        if booking.flight_number
        else ""
    )

    return f"""
        <html>
        <body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #2e7d32;">Your Cab Booking is Confirmed!</h2>
            
            <p>Hello{greeting},</p>
            
            <p>Great news! Your cab booking with <strong>{escape_html(shop.name)}</strong> has been confirmed.</p>
            
            <div style="background: #e8f5e9; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <h3 style="margin-top: 0; color: #2e7d32;">Trip Details</h3>
                <p><strong>From:</strong> {escape_html(booking.pickup_text)}</p>
                <p><strong>To:</strong> {escape_html(booking.drop_text)}</p>
                <p><strong>Pickup Time:</strong> {escape_html(pickup_time_str)}</p>
                <p><strong>Vehicle:</strong> {escape_html(vehicle_label)}</p>
                {flight_html}
            </div>
            
            <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <h3 style="margin-top: 0;">Fare</h3>
                <p style="font-size: 1.5em; color: #2e7d32; margin: 0;"><strong>${escape_html(booking.final_price)}</strong></p>
            </div>
            
            <p style="color: #666;">
                Your driver will contact you before pickup. Please be ready at the pickup location on time.
            </p>
            
            <p style="color: #666; font-size: 12px; margin-top: 40px;">
                Booking ID: {escape_html(booking.id)}
            </p>
        </body>
        </html>
        """


def build_customer_booking_rejected_html(booking: CabBooking, shop: Shop) -> str:
    """Build HTML body for customer cab booking rejection with all dynamic values escaped."""
    pickup_time_str = booking.pickup_time.strftime("%B %d, %Y at %I:%M %p")
    greeting = f" {escape_html(booking.customer_name)}" if booking.customer_name else ""
    reason_text = (
        f"<p><strong>Reason:</strong> {escape_html(booking.rejection_reason)}</p>"
        if booking.rejection_reason
        else ""
    )

    return f"""
        <html>
        <body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #d32f2f;">Booking Could Not Be Confirmed</h2>
            
            <p>Hello{greeting},</p>
            
            <p>Unfortunately, we were unable to confirm your cab booking request with <strong>{escape_html(shop.name)}</strong>.</p>
            
            {reason_text}
            
            <div style="background: #ffebee; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <h3 style="margin-top: 0;">Original Request</h3>
                <p><strong>From:</strong> {escape_html(booking.pickup_text)}</p>
                <p><strong>To:</strong> {escape_html(booking.drop_text)}</p>
                <p><strong>Pickup Time:</strong> {escape_html(pickup_time_str)}</p>
            </div>
            
            <p>
                We apologize for any inconvenience. Please feel free to submit a new booking request 
                for a different date/time, or contact us directly for assistance.
            </p>
            
            <p style="color: #666; font-size: 12px; margin-top: 40px;">
                Booking ID: {escape_html(booking.id)}
            </p>
        </body>
        </html>
        """


async def notify_owner_new_booking(
    session: AsyncSession,
    booking: CabBooking,
    owner_email: Optional[str] = None,
) -> bool:
    """
    Send notification to the shop owner about a new cab booking.
    
    Args:
        session: Database session
        booking: The newly created CabBooking
    
    Returns:
        True if notification was sent, False otherwise
    """
    try:
        # Get shop info
        result = await session.execute(
            select(Shop).where(Shop.id == booking.shop_id)
        )
        shop = result.scalar_one_or_none()
        
        if not shop:
            logger.warning(f"Shop not found for booking {booking.id}")
            return False
        
        # For now, log the notification - full email implementation in STEP 7
        logger.info(
            f"[CAB NOTIFICATION] New booking {booking.id} for shop '{shop.name}':\n"
            f"  Pickup: {booking.pickup_text}\n"
            f"  Drop: {booking.drop_text}\n"
            f"  Time: {booking.pickup_time}\n"
            f"  Vehicle: {booking.vehicle_type.value}\n"
            f"  Distance: {booking.distance_miles} miles\n"
            f"  Price: ${booking.final_price}"
        )
        
        # Check if email is configured
        if not settings.resend_api_key or not settings.resend_from:
            logger.warning("Email not configured (Resend). Skipping notification.")
            return False

        resolved_owner_email = owner_email if isinstance(owner_email, str) else ""
        if not resolved_owner_email.strip() and session is not None:
            owner_result = await session.execute(
                select(CabOwner.email).where(
                    CabOwner.shop_id == booking.shop_id,
                    CabOwner.active.is_(True),
                )
            )
            db_email = owner_result.scalar_one_or_none()
            if isinstance(db_email, str):
                resolved_owner_email = db_email

        if not resolved_owner_email.strip():
            logger.warning(
                f"No cab owner email configured for shop_id={booking.shop_id}. "
                f"Skipping notification for booking {booking.id}."
            )
            return False
        
        subject = sanitize_email_header(
            f"🚗 New Cab Booking Request - {booking.pickup_text} to {booking.drop_text}"
        )
        html_content = build_owner_new_booking_html(booking, shop, settings.public_api_base)

        sent = await send_html_email(
            to_email=resolved_owner_email,
            subject=subject,
            html=html_content,
            from_email=settings.resend_from,
            api_key=settings.resend_api_key,
        )
        if sent:
            logger.info(f"Sent cab booking notification email for booking {booking.id}")
        return sent
        
    except Exception as e:
        logger.error(f"Failed to send cab booking notification: {e}")
        return False


async def notify_customer_booking_confirmed(
    session: AsyncSession,
    booking: CabBooking,
) -> bool:
    """
    Send confirmation notification to customer when booking is confirmed.
    
    Args:
        session: Database session
        booking: The confirmed CabBooking
    
    Returns:
        True if notification was sent, False otherwise
    """
    try:
        if not booking.customer_email:
            logger.warning(f"No customer email for booking {booking.id}, skipping notification")
            return False
        
        # Get shop info
        result = await session.execute(
            select(Shop).where(Shop.id == booking.shop_id)
        )
        shop = result.scalar_one_or_none()
        
        if not shop:
            logger.warning(f"Shop not found for booking {booking.id}")
            return False
        
        # Check if email is configured
        if not settings.resend_api_key or not settings.resend_from:
            logger.warning("Email not configured (Resend). Skipping notification.")
            return False
        
        subject = sanitize_email_header(f"✅ Cab Booking Confirmed - {shop.name}")
        html_content = build_customer_booking_confirmed_html(booking, shop)

        sent = await send_html_email(
            to_email=booking.customer_email,
            subject=subject,
            html=html_content,
            from_email=settings.resend_from,
            api_key=settings.resend_api_key,
        )
        if sent:
            logger.info(f"Sent booking confirmation email for booking {booking.id}")
        return sent
        
    except Exception as e:
        logger.error(f"Failed to send booking confirmation email: {e}")
        return False


async def notify_customer_booking_rejected(
    session: AsyncSession,
    booking: CabBooking,
) -> bool:
    """
    Send rejection notification to customer when booking is rejected.
    
    Args:
        session: Database session
        booking: The rejected CabBooking
    
    Returns:
        True if notification was sent, False otherwise
    """
    try:
        if not booking.customer_email:
            logger.warning(f"No customer email for booking {booking.id}, skipping notification")
            return False
        
        # Get shop info
        result = await session.execute(
            select(Shop).where(Shop.id == booking.shop_id)
        )
        shop = result.scalar_one_or_none()
        
        if not shop:
            logger.warning(f"Shop not found for booking {booking.id}")
            return False
        
        # Check if email is configured
        if not settings.resend_api_key or not settings.resend_from:
            logger.warning("Email not configured (Resend). Skipping notification.")
            return False
        
        subject = sanitize_email_header(f"Cab Booking Update - {shop.name}")
        html_content = build_customer_booking_rejected_html(booking, shop)

        sent = await send_html_email(
            to_email=booking.customer_email,
            subject=subject,
            html=html_content,
            from_email=settings.resend_from,
            api_key=settings.resend_api_key,
        )
        if sent:
            logger.info(f"Sent booking rejection email for booking {booking.id}")
        return sent
        
    except Exception as e:
        logger.error(f"Failed to send booking rejection email: {e}")
        return False
