from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.webhooks.models import WebhookEvent, WebhookStatus


async def store_event_if_new(
    session: AsyncSession,
    *,
    provider: str,
    provider_event_id: str,
    event_type: str,
    payload: dict[str, Any],
) -> bool:
    """Insert a webhook event once.

    Returns True when the event still needs processing: either it was just
    inserted, or a previous delivery stored it but it was never processed
    (for example because the task broker was unavailable at the time).
    """
    stmt = (
        pg_insert(WebhookEvent)
        .values(
            provider=provider,
            provider_event_id=provider_event_id,
            event_type=event_type,
            payload=payload,
        )
        .on_conflict_do_nothing(constraint="uq_provider_event")
        .returning(WebhookEvent.id)
    )
    result = await session.execute(stmt)
    if result.scalar_one_or_none() is not None:
        return True

    existing_status = (
        await session.execute(
            select(WebhookEvent.status).where(
                WebhookEvent.provider == provider,
                WebhookEvent.provider_event_id == provider_event_id,
            )
        )
    ).scalar_one_or_none()
    return existing_status == WebhookStatus.RECEIVED
