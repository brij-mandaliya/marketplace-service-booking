from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

import stripe
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.errors import PaymentProviderError
from app.modules.payments.base import CheckoutResult, RefundResult

logger = logging.getLogger("payments.stripe")


class StripeProvider:
    name = "stripe"

    def __init__(self) -> None:
        if not settings.STRIPE_SECRET_KEY:
            raise PaymentProviderError("STRIPE_SECRET_KEY is not configured")
        stripe.api_key = settings.STRIPE_SECRET_KEY
        stripe.api_version = settings.STRIPE_API_VERSION

    # ------------------------------------------------------------------
    # Checkout
    # ------------------------------------------------------------------
    async def create_checkout(
        self,
        *,
        booking_id: str,
        amount_minor: int,
        currency: str,
        customer_email: str,
        idempotency_key: str,
    ) -> CheckoutResult:
        # Stripe requires expires_at between 30 minutes and 24 hours.
        expires_at = int((datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp())

        def _create() -> object:
            return stripe.checkout.Session.create(
                mode="payment",
                customer_email=customer_email,
                line_items=[
                    {
                        "price_data": {
                            "currency": currency.lower(),
                            "unit_amount": amount_minor,
                            "product_data": {"name": f"Booking {booking_id}"},
                        },
                        "quantity": 1,
                    }
                ],
                payment_intent_data={
                    "transfer_group": f"booking_{booking_id}",
                    "metadata": {"booking_id": booking_id},
                },
                metadata={"booking_id": booking_id},
                success_url=(f"{settings.WEB_URL}/bookings/{booking_id}?status=success"),
                cancel_url=(f"{settings.WEB_URL}/bookings/{booking_id}?status=cancelled"),
                expires_at=expires_at,
                idempotency_key=idempotency_key,
            )

        try:
            session = await run_in_threadpool(_create)
        except stripe.StripeError as exc:  # type: ignore[attr-defined]
            logger.exception("stripe.checkout_failed")
            raise PaymentProviderError(str(exc)) from exc

        return CheckoutResult(
            provider_session_id=session.id,  # type: ignore[attr-defined]
            checkout_url=session.url,  # type: ignore[attr-defined]
        )

    # ------------------------------------------------------------------
    # Connect onboarding
    # ------------------------------------------------------------------
    async def create_connect_account(
        self, *, email: str, vendor_id: str, idempotency_key: str
    ) -> str:
        try:
            account = await run_in_threadpool(
                lambda: stripe.Account.create(
                    type="express",
                    email=email,
                    metadata={"vendor_id": vendor_id},
                    idempotency_key=idempotency_key,
                )
            )
        except stripe.StripeError as exc:  # type: ignore[attr-defined]
            raise PaymentProviderError(str(exc)) from exc
        return account.id  # type: ignore[attr-defined]

    async def create_account_link(self, *, account_id: str) -> str:
        try:
            link = await run_in_threadpool(
                lambda: stripe.AccountLink.create(
                    account=account_id,
                    refresh_url=settings.STRIPE_CONNECT_REFRESH_URL,
                    return_url=settings.STRIPE_CONNECT_RETURN_URL,
                    type="account_onboarding",
                )
            )
        except stripe.StripeError as exc:  # type: ignore[attr-defined]
            raise PaymentProviderError(str(exc)) from exc
        return link.url  # type: ignore[attr-defined]

    # ------------------------------------------------------------------
    # Payouts and refunds
    # ------------------------------------------------------------------
    async def expire_checkout(self, *, provider_session_id: str) -> bool:
        def _expire() -> bool:
            session = stripe.checkout.Session.retrieve(provider_session_id)
            status = getattr(session, "status", None)
            if status == "complete":
                return False
            if status == "open":
                stripe.checkout.Session.expire(provider_session_id)
            return True

        try:
            return await run_in_threadpool(_expire)
        except stripe.StripeError as exc:  # type: ignore[attr-defined]
            raise PaymentProviderError(str(exc)) from exc

    async def _latest_charge_id(self, payment_intent_id: str) -> str | None:
        try:
            intent = await run_in_threadpool(
                lambda: stripe.PaymentIntent.retrieve(payment_intent_id)
            )
        except stripe.StripeError as exc:  # type: ignore[attr-defined]
            raise PaymentProviderError(str(exc)) from exc
        charge = getattr(intent, "latest_charge", None)
        if isinstance(charge, str):
            return charge
        return getattr(charge, "id", None)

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
        # Tie the transfer to the originating charge so it draws on that
        # charge's funds even while they are still pending in the platform
        # balance, instead of failing with "insufficient available funds".
        source_transaction = (
            await self._latest_charge_id(payment_intent_id) if payment_intent_id else None
        )
        params: dict[str, object] = {
            "amount": amount_minor,
            "currency": currency.lower(),
            "destination": vendor_account_id,
            "transfer_group": f"booking_{booking_id}",
            "metadata": {"booking_id": booking_id},
            "idempotency_key": idempotency_key,
        }
        if source_transaction:
            params["source_transaction"] = source_transaction
        try:
            transfer = await run_in_threadpool(
                lambda: stripe.Transfer.create(**params)  # type: ignore[arg-type]
            )
        except stripe.StripeError as exc:  # type: ignore[attr-defined]
            raise PaymentProviderError(str(exc)) from exc
        return transfer.id  # type: ignore[attr-defined]

    async def refund_payment(
        self,
        *,
        payment_intent_id: str,
        amount_minor: int,
        idempotency_key: str,
    ) -> RefundResult:
        try:
            refund = await run_in_threadpool(
                lambda: stripe.Refund.create(
                    payment_intent=payment_intent_id,
                    amount=amount_minor,
                    idempotency_key=idempotency_key,
                )
            )
        except stripe.StripeError as exc:  # type: ignore[attr-defined]
            raise PaymentProviderError(str(exc)) from exc
        return RefundResult(
            provider_refund_id=refund.id,  # type: ignore[attr-defined]
            status=refund.status or "unknown",  # type: ignore[attr-defined]
        )

    async def reverse_transfer(
        self,
        *,
        transfer_id: str,
        amount_minor: int,
        idempotency_key: str,
    ) -> str:
        try:
            reversal = await run_in_threadpool(
                lambda: stripe.Transfer.create_reversal(
                    transfer_id,
                    amount=amount_minor,
                    idempotency_key=idempotency_key,
                )
            )
        except stripe.StripeError as exc:  # type: ignore[attr-defined]
            raise PaymentProviderError(str(exc)) from exc
        return reversal.id  # type: ignore[attr-defined]

    # ------------------------------------------------------------------
    # Webhooks
    # ------------------------------------------------------------------
    def verify_webhook(self, payload: bytes, signature: str) -> dict:
        try:
            return stripe.Webhook.construct_event(  # type: ignore[return-value]
                payload, signature, settings.STRIPE_WEBHOOK_SECRET
            )
        except (ValueError, stripe.SignatureVerificationError) as exc:  # type: ignore[attr-defined]
            raise PaymentProviderError("Invalid Stripe signature") from exc
