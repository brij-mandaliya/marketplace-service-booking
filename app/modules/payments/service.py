from __future__ import annotations

import structlog

from app.core.config import settings
from app.core.errors import PaymentProviderError
from app.modules.payments.base import PaymentProvider
from app.modules.payments.mock_provider import MockProvider
from app.modules.payments.stripe_provider import StripeProvider

logger = structlog.get_logger("payments")


def get_payment_provider() -> PaymentProvider:
    """Return the configured payment provider.

    Stripe is the production adapter. Only in *development* do we fall back to
    the mock provider when Stripe is selected without a key, so a fresh clone
    still boots. Everywhere else a missing key is a hard error: silently using
    the mock provider would accept unsigned webhooks.
    """
    if settings.PAYMENT_PROVIDER == "stripe" and settings.STRIPE_SECRET_KEY:
        return StripeProvider()
    if not settings.is_development:
        raise PaymentProviderError(
            "The mock payment provider is disabled outside development; "
            "configure PAYMENT_PROVIDER=stripe with STRIPE_SECRET_KEY."
        )
    if settings.PAYMENT_PROVIDER == "stripe":
        logger.warning(
            "payments.stripe_key_missing",
            message="Falling back to MockProvider; set STRIPE_SECRET_KEY to use Stripe.",
        )
    return MockProvider()
