"""Idempotent demo seed.

Run with:  python scripts/seed.py
"""

from __future__ import annotations

import sys
import uuid
from datetime import datetime, time, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.core.security import hash_password
from app.db.models import (  # noqa: F401 - registers all models
    AvailabilityRule,
    Booking,
    LedgerEntry,
    Payment,
    PlatformSetting,
    Service,
    Transfer,
    User,
    VendorProfile,
)
from app.db.sync_session import sync_session
from app.modules.auth.models import UserRole, UserStatus
from app.modules.bookings.models import BookingStatus
from app.modules.ledger.commission import split_amount
from app.modules.ledger.models import LedgerEntryType
from app.modules.payments.models import (
    PaymentStatus,
    TransferStatus,
)
from app.modules.vendors.models import OnboardingStatus

ADMIN = ("admin@marketplace.dev", "Admin123!", "Platform Admin", UserRole.ADMIN)
VENDORS = [
    ("vendor1@marketplace.dev", "Vendor123!", "Aarti Home Services", "Home Cleaning", 1500),
    ("vendor2@marketplace.dev", "Vendor123!", "Rohan Fitness Studio", "Personal Training", 1800),
]
CUSTOMERS = [
    ("customer1@marketplace.dev", "Customer123!", "Priya Sharma"),
    ("customer2@marketplace.dev", "Customer123!", "Karan Mehta"),
]

SERVICES = [
    (
        "Home Cleaning",
        "Deep home cleaning",
        "Full home deep clean, up to 2 bedrooms.",
        120,
        1499_00,
    ),
    (
        "Home Cleaning",
        "Kitchen + bathroom refresh",
        "Targeted deep clean for kitchen and baths.",
        90,
        999_00,
    ),
    (
        "Personal Training",
        "1:1 strength session",
        "Personalised strength coaching at your home.",
        60,
        1200_00,
    ),
    (
        "Personal Training",
        "Mobility and recovery",
        "Guided mobility work and recovery plan.",
        45,
        800_00,
    ),
]


def _upsert_user(
    session,
    *,
    email: str,
    password: str,
    full_name: str,
    role: UserRole,
) -> User:
    user = session.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if user is not None:
        return user
    user = User(
        id=uuid.uuid4(),
        email=email,
        password_hash=hash_password(password),
        full_name=full_name,
        role=role,
        status=UserStatus.ACTIVE,
    )
    session.add(user)
    session.flush()
    return user


def main() -> int:
    from app.core.config import settings

    if not settings.is_development:
        # The seed creates accounts with published passwords (Admin123!).
        print(f"Refusing to seed demo data with APP_ENV={settings.APP_ENV}.", file=sys.stderr)
        return 1
    now = datetime.now(timezone.utc)
    with sync_session() as session:
        setting = session.get(PlatformSetting, 1)
        if setting is None:
            session.add(PlatformSetting(id=1, default_commission_bps=1500))

        _upsert_user(session, email=ADMIN[0], password=ADMIN[1], full_name=ADMIN[2], role=ADMIN[3])

        vendors: list[tuple[User, VendorProfile]] = []
        for email, password, display, category, bps in VENDORS:
            user = _upsert_user(
                session,
                email=email,
                password=password,
                full_name=display,
                role=UserRole.VENDOR,
            )
            profile = session.get(VendorProfile, user.id)
            if profile is None:
                profile = VendorProfile(
                    user_id=user.id,
                    display_name=display,
                    bio=f"{display} — trusted local professional.",
                    stripe_account_id=f"acct_mock_seed_{user.id.hex[:16]}",
                    onboarding_status=OnboardingStatus.ACTIVE,
                    payouts_enabled=True,
                    approved_by_admin=True,
                    commission_bps=bps,
                )
                session.add(profile)
                session.flush()
            else:
                profile.approved_by_admin = True
                profile.payouts_enabled = True
                profile.onboarding_status = OnboardingStatus.ACTIVE
            vendors.append((user, profile))

            has_rules = session.execute(
                select(AvailabilityRule.id).where(AvailabilityRule.vendor_id == user.id)
            ).first()
            if not has_rules:
                for weekday in range(0, 5):
                    session.add(
                        AvailabilityRule(
                            id=uuid.uuid4(),
                            vendor_id=user.id,
                            weekday=weekday,
                            start_time=time(9, 0),
                            end_time=time(17, 0),
                            timezone="Asia/Kolkata",
                        )
                    )
            session.flush()

            existing_service = session.execute(
                select(Service.id).where(Service.vendor_id == user.id)
            ).first()
            if not existing_service:
                for category_name, title, description, duration, price in SERVICES:
                    if category_name != category:
                        continue
                    session.add(
                        Service(
                            id=uuid.uuid4(),
                            vendor_id=user.id,
                            category=category_name,
                            title=f"{title} with {display}",
                            description=description,
                            duration_minutes=duration,
                            price_minor=price,
                            currency="INR",
                            is_active=True,
                        )
                    )
        session.flush()

        customers: list[User] = []
        for email, password, full_name in CUSTOMERS:
            user = _upsert_user(
                session,
                email=email,
                password=password,
                full_name=full_name,
                role=UserRole.CUSTOMER,
            )
            customers.append(user)

        # Seed one completed booking with payout ledger, so vendor earnings look real.
        first_service = (
            session.execute(select(Service).where(Service.vendor_id == vendors[0][0].id))
            .scalars()
            .first()
        )
        if first_service is not None:
            already = session.execute(
                select(Booking.id).where(
                    Booking.customer_id == customers[0].id,
                    Booking.service_id == first_service.id,
                    Booking.status == BookingStatus.COMPLETED,
                )
            ).first()
            if not already:
                starts = now - timedelta(days=3)
                booking = Booking(
                    id=uuid.uuid4(),
                    customer_id=customers[0].id,
                    vendor_id=first_service.vendor_id,
                    service_id=first_service.id,
                    starts_at=starts,
                    ends_at=starts + timedelta(minutes=first_service.duration_minutes),
                    status=BookingStatus.COMPLETED,
                    price_minor=first_service.price_minor,
                    currency=first_service.currency,
                )
                session.add(booking)
                session.flush()
                fee, share = split_amount(
                    first_service.price_minor, vendors[0][1].commission_bps or 1500
                )
                payment = Payment(
                    id=uuid.uuid4(),
                    booking_id=booking.id,
                    provider="mock",
                    payment_intent_id=f"pi_mock_seed_{booking.id.hex[:16]}",
                    amount_minor=booking.price_minor,
                    currency=booking.currency,
                    status=PaymentStatus.SUCCEEDED,
                    idempotency_key=f"seed:payment:{booking.id}",
                )
                transfer = Transfer(
                    id=uuid.uuid4(),
                    booking_id=booking.id,
                    vendor_id=booking.vendor_id,
                    amount_minor=share,
                    provider_transfer_id=f"tr_mock_seed_{booking.id.hex[:16]}",
                    status=TransferStatus.CREATED,
                    idempotency_key=f"seed:transfer:{booking.id}",
                )
                session.add_all([payment, transfer])
                session.flush()
                reference = payment.payment_intent_id
                session.add_all(
                    [
                        LedgerEntry(
                            booking_id=booking.id,
                            vendor_id=booking.vendor_id,
                            entry_type=LedgerEntryType.CHARGE,
                            amount_minor=booking.price_minor,
                            currency=booking.currency,
                            reference_id=reference,
                        ),
                        LedgerEntry(
                            booking_id=booking.id,
                            vendor_id=booking.vendor_id,
                            entry_type=LedgerEntryType.TRANSFER,
                            amount_minor=-share,
                            currency=booking.currency,
                            reference_id=transfer.provider_transfer_id,
                        ),
                        LedgerEntry(
                            booking_id=booking.id,
                            vendor_id=booking.vendor_id,
                            entry_type=LedgerEntryType.PLATFORM_FEE,
                            amount_minor=-fee,
                            currency=booking.currency,
                            reference_id=transfer.provider_transfer_id,
                        ),
                    ]
                )

        # Seed one upcoming confirmed booking for the demo.
        second_service = (
            session.execute(select(Service).where(Service.vendor_id == vendors[1][0].id))
            .scalars()
            .first()
        )
        if second_service is not None:
            already = session.execute(
                select(Booking.id).where(
                    Booking.customer_id == customers[1].id,
                    Booking.service_id == second_service.id,
                    Booking.status == BookingStatus.CONFIRMED,
                )
            ).first()
            if not already:
                starts = now + timedelta(days=2, hours=2)
                booking = Booking(
                    id=uuid.uuid4(),
                    customer_id=customers[1].id,
                    vendor_id=second_service.vendor_id,
                    service_id=second_service.id,
                    starts_at=starts,
                    ends_at=starts + timedelta(minutes=second_service.duration_minutes),
                    status=BookingStatus.CONFIRMED,
                    price_minor=second_service.price_minor,
                    currency=second_service.currency,
                )
                session.add(booking)
                session.flush()
                payment = Payment(
                    id=uuid.uuid4(),
                    booking_id=booking.id,
                    provider="mock",
                    payment_intent_id=f"pi_mock_seed_{booking.id.hex[:16]}",
                    amount_minor=booking.price_minor,
                    currency=booking.currency,
                    status=PaymentStatus.SUCCEEDED,
                    idempotency_key=f"seed:payment:{booking.id}",
                )
                session.add(payment)
                session.flush()
                session.add(
                    LedgerEntry(
                        booking_id=booking.id,
                        vendor_id=booking.vendor_id,
                        entry_type=LedgerEntryType.CHARGE,
                        amount_minor=booking.price_minor,
                        currency=booking.currency,
                        reference_id=payment.payment_intent_id,
                    )
                )

        session.commit()

    print("\nSeed complete. Demo credentials (test mode):")
    print("  Admin     : admin@marketplace.dev / Admin123!")
    print("  Vendor 1  : vendor1@marketplace.dev / Vendor123!")
    print("  Vendor 2  : vendor2@marketplace.dev / Vendor123!")
    print("  Customer 1: customer1@marketplace.dev / Customer123!")
    print("  Customer 2: customer2@marketplace.dev / Customer123!\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
