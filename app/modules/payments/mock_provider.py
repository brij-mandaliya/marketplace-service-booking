from __future__ import annotations

import json
import uuid

import structlog

from app.core.config import settings
from app.core.errors import PaymentProviderError
from app.modules.payments.base import CheckoutResult, RefundResult

logger = structlog.get_logger("payments.mock")


class MockProvider:
    """Zero-configuration provider used for local demos and tests.

    It mirrors the Stripe provider contract but never contacts a third party.
    The frontend ``/mock-checkout`` page calls the mock-pay endpoint, which
    simulates the webhook confirmation path.
    """

    name = "mock"

    async def create_checkout(
        self,
        *,
        booking_id: str,
        amount_minor: int,
        currency: str,
        customer_email: str,
        idempotency_key: str,
    ) -> CheckoutResult:
        session_id = f"cs_mock_{uuid.uuid4().hex[:24]}"
        url = f"{settings.WEB_URL}/mock-checkout/{booking_id}?session={session_id}"
        logger.info(
            "checkout.created",
            booking_id=booking_id,
            amount_minor=amount_minor,
            currency=currency,
        )
        return CheckoutResult(provider_session_id=session_id, checkout_url=url)

    async def create_connect_account(
        self, *, email: str, vendor_id: str, idempotency_key: str
    ) -> str:
        return f"acct_mock_{uuid.uuid4().hex[:20]}"

    async def create_account_link(self, *, account_id: str) -> str:
        return f"{settings.WEB_URL}/vendor/onboarding/done?mock=1"

    async def expire_checkout(self, *, provider_session_id: str) -> bool:
        logger.info("checkout.expired", provider_session_id=provider_session_id)
        return True

    async def transfer_to_vendor(
        self,
        *,
        booking_id: str,
        vendor_account_id: str,
        amount_minor: int,
        currency: str,
        idempotency_key: str,
        payment_intent_id: str | None = None,
    ) -> str:
        transfer_id = f"tr_mock_{uuid.uuid4().hex[:24]}"
        logger.info(
            "transfer.created",
            booking_id=booking_id,
            amount_minor=amount_minor,
            vendor_account_id=vendor_account_id,
            transfer_id=transfer_id,
        )
        return transfer_id

    async def refund_payment(
        self,
        *,
        payment_intent_id: str,
        amount_minor: int,
        idempotency_key: str,
    ) -> RefundResult:
        refund_id = f"re_mock_{uuid.uuid4().hex[:24]}"
        logger.info(
            "refund.created",
            payment_intent_id=payment_intent_id,
            amount_minor=amount_minor,
            refund_id=refund_id,
        )
        return RefundResult(provider_refund_id=refund_id, status="succeeded")

    async def reverse_transfer(
        self,
        *,
        transfer_id: str,
        amount_minor: int,
        idempotency_key: str,
    ) -> str:
        return f"trr_mock_{uuid.uuid4().hex[:24]}"

    def verify_webhook(self, payload: bytes, signature: str) -> dict:
        # Mock mode trusts the local caller (used by the simulator only). The
        # settings validator guarantees this provider never runs outside
        # development; this check is defence in depth.
        if not settings.is_development:
            raise PaymentProviderError("Mock webhooks are disabled outside development")
        try:
            data = json.loads(payload)
        except json.JSONDecodeError as exc:
            raise PaymentProviderError("Invalid JSON webhook payload") from exc
        if not isinstance(data, dict):
            raise PaymentProviderError("Invalid webhook payload")
        return data
