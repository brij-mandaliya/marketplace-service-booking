"""Replay a stored webhook event.

Usage:
    python scripts/replay_webhook.py <provider_event_id>

The event is reset to RECEIVED and processed inline through the same Celery task
used in production, so handlers, ledger entries and idempotency behave exactly
as they would for a live delivery.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.sync_session import sync_session
from app.modules.webhooks.models import WebhookEvent, WebhookStatus
from app.workers.tasks_payments import process_stripe_event


def _find(session: Session, provider_event_id: str) -> WebhookEvent | None:
    return session.execute(
        select(WebhookEvent).where(WebhookEvent.provider_event_id == provider_event_id)
    ).scalar_one_or_none()


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: python scripts/replay_webhook.py <provider_event_id>")
        return 2

    provider_event_id = argv[1]
    with sync_session() as session:
        event = _find(session, provider_event_id)
        if event is None:
            print(f"No webhook event found for {provider_event_id}")
            return 1
        previous_status = event.status.value
        print(f"Replaying {event.event_type} ({provider_event_id}) from status {previous_status}")
        event.status = WebhookStatus.RECEIVED
        event.last_error = None
        session.commit()

    result = process_stripe_event.apply(args=(provider_event_id,))
    if not result.successful():
        print(f"Replay failed: {result.result!r}")
        return 1

    with sync_session() as session:
        event = _find(session, provider_event_id)
        print(f"Final status: {event.status.value if event else 'missing'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
