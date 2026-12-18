"""Import every model so SQLAlchemy metadata and Alembic see the full schema."""

from app.modules.admin.models import PlatformSetting
from app.modules.audit.models import AuditLog
from app.modules.auth.models import RefreshToken, User
from app.modules.availability.models import AvailabilityException, AvailabilityRule
from app.modules.bookings.models import Booking
from app.modules.catalog.models import Service
from app.modules.ledger.models import LedgerEntry
from app.modules.payments.models import Payment, Refund, Transfer
from app.modules.vendors.models import VendorProfile
from app.modules.webhooks.models import WebhookEvent

__all__ = [
    "PlatformSetting",
    "AuditLog",
    "RefreshToken",
    "User",
    "AvailabilityException",
    "AvailabilityRule",
    "Booking",
    "Service",
    "LedgerEntry",
    "Payment",
    "Refund",
    "Transfer",
    "VendorProfile",
    "WebhookEvent",
]
