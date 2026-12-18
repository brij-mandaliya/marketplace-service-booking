from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class CheckoutResult:
    provider_session_id: str
    checkout_url: str


@dataclass(frozen=True)
class RefundResult:
    provider_refund_id: str
    status: str


@dataclass(frozen=True)
class OnboardingResult:
    account_id: str
    onboarding_url: str


class PaymentProvider(Protocol):
    name: str

    async def create_checkout(
        self,
        *,
        booking_id: str,
        amount_minor: int,
        currency: str,
        customer_email: str,
        idempotency_key: str,
    ) -> CheckoutResult: ...

    async def create_connect_account(
        self,
        *,
        email: str,
        vendor_id: str,
        idempotency_key: str,
    ) -> str: ...

    async def create_account_link(
        self,
        *,
        account_id: str,
    ) -> str: ...

    async def expire_checkout(self, *, provider_session_id: str) -> bool:
        """Expire an open checkout session so it can no longer be paid.

        Returns False when the session was already *completed* (the customer
        paid it), True when it is now unusable (expired just now or before).
        """
        ...

    async def transfer_to_vendor(
        self,
        *,
        booking_id: str,
        vendor_account_id: str,
        amount_minor: int,
        currency: str,
        idempotency_key: str,
        payment_intent_id: str | None = None,
    ) -> str: ...

    async def refund_payment(
        self,
        *,
        payment_intent_id: str,
        amount_minor: int,
        idempotency_key: str,
    ) -> RefundResult: ...

    async def reverse_transfer(
        self,
        *,
        transfer_id: str,
        amount_minor: int,
        idempotency_key: str,
    ) -> str: ...

    def verify_webhook(self, payload: bytes, signature: str) -> dict: ...
