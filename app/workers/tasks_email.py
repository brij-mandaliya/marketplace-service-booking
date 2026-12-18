from __future__ import annotations

import uuid

from celery import shared_task

from app.core.config import settings
from app.core.logging import get_logger
from app.db.sync_session import sync_session
from app.modules.auth.models import User, UserStatus
from app.modules.bookings.models import Booking
from app.modules.catalog.models import Service
from app.modules.vendors.models import VendorProfile
from app.services.email import esc, send_email_sync

logger = get_logger("workers.email")


# Stripe's zero-decimal currencies: the minor unit *is* the major unit.
_ZERO_DECIMAL = {
    "BIF",
    "CLP",
    "DJF",
    "GNF",
    "JPY",
    "KMF",
    "KRW",
    "MGA",
    "PYG",
    "RWF",
    "UGX",
    "VND",
    "VUV",
    "XAF",
    "XOF",
    "XPF",
}


def _format_amount(amount_minor: int, currency: str) -> str:
    code = currency.upper()
    if code in _ZERO_DECIMAL:
        return f"{amount_minor:,} {code}"
    return f"{amount_minor // 100:,}.{amount_minor % 100:02d} {code}"


@shared_task(name="app.workers.tasks_email.send_booking_email")
def send_booking_email(user_id: str, template: str, booking_id: str) -> None:
    try:
        user_uuid = uuid.UUID(str(user_id))
        booking_uuid = uuid.UUID(str(booking_id))
    except (ValueError, TypeError):
        return

    with sync_session() as session:
        user = session.get(User, user_uuid)
        booking = session.get(Booking, booking_uuid)
        if user is None or booking is None:
            return
        service = session.get(Service, booking.service_id)
        vendor = session.get(VendorProfile, booking.vendor_id)
        # Every value below may be user-controlled: escape before templating.
        name = esc(user.full_name)
        title = esc(service.title if service else "your booking")
        vendor_name = esc(vendor.display_name if vendor else "the vendor")
        when = esc(booking.starts_at.strftime("%Y-%m-%d %H:%M UTC"))
        amount = esc(_format_amount(booking.price_minor, booking.currency))
        email = user.email

    if template == "booking_confirmed":
        subject = "Your booking is confirmed"
        body = (
            f"Hi {name},<br/>Your booking for <b>{title}</b> with "
            f"<b>{vendor_name}</b> is confirmed for {when}.<br/>"
            f"Amount: {amount}."
        )
    elif template == "booking_cancelled":
        subject = "Your booking was cancelled"
        body = (
            f"Hi {name},<br/>Your booking for <b>{title}</b> on {when} was cancelled. "
            "Any refund due is on its way to your original payment method."
        )
    else:
        subject = "Booking update"
        body = f"Hi {name},<br/>There is an update to your booking for {title}."

    send_email_sync(email, subject, body)


@shared_task(name="app.workers.tasks_email.send_password_reset_email")
def send_password_reset_email(user_id: str) -> None:
    from app.modules.auth.service import build_password_reset_link

    try:
        user_uuid = uuid.UUID(str(user_id))
    except (ValueError, TypeError):
        return
    with sync_session() as session:
        user = session.get(User, user_uuid)
        if user is None or user.status != UserStatus.ACTIVE:
            return
        link = esc(build_password_reset_link(user))
        name = esc(user.full_name)
        email = user.email

    send_email_sync(
        email,
        "Reset your password",
        f"Hi {name},<br/>Click the link below to reset your password. This link expires in "
        f"{settings.PASSWORD_RESET_TTL_MIN} minutes and can be used once.<br/>"
        f'<a href="{link}">{link}</a><br/>'
        "If you did not ask for this, you can ignore this email.",
    )
