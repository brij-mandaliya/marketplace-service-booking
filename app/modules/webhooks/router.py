from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_db
from app.core.errors import PaymentProviderError
from app.core.logging import get_logger
from app.modules.payments.service import get_payment_provider
from app.modules.webhooks.repository import store_event_if_new
from app.workers.enqueue import enqueue_after_commit

logger = get_logger("webhooks")
router = APIRouter(prefix="/webhooks", tags=["webhooks"])


@router.post("/stripe", status_code=status.HTTP_200_OK)
async def stripe_webhook(
    request: Request,
    session: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    # Read the raw body *before* any parsing. Signature covers exact bytes.
    payload = await request.body()
    signature = request.headers.get("stripe-signature", "")

    try:
        provider = get_payment_provider()
    except PaymentProviderError as exc:
        logger.error("webhook.provider_unavailable", error=str(exc))
        raise HTTPException(status_code=503, detail="Payments are not configured") from exc
    if provider.name == "stripe" and not signature:
        raise HTTPException(status_code=400, detail="Missing Stripe signature")

    try:
        event = provider.verify_webhook(payload, signature)
    except PaymentProviderError as exc:
        logger.warning("webhook.signature_invalid", error=str(exc))
        raise HTTPException(status_code=400, detail="Invalid signature") from exc

    event_id = event.get("id")
    event_type = event.get("type")
    if not event_id or not event_type:
        raise HTTPException(status_code=400, detail="Malformed event")

    needs_processing = await store_event_if_new(
        session,
        provider=provider.name,
        provider_event_id=event_id,
        event_type=event_type,
        payload=event,
    )
    if needs_processing:
        from app.workers.tasks_payments import process_stripe_event

        # Dispatched only after the event row is committed, so the worker can
        # always read it. If the broker is down, the event stays RECEIVED and
        # the reconciliation sweeper (or Stripe's redelivery) picks it up.
        enqueue_after_commit(session, process_stripe_event, event_id)
    await session.commit()
    return {"received": True}
