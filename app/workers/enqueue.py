"""Task dispatch helpers.

Two rules keep background work from being lost or running against data that
does not exist yet:

1. **Never enqueue inside an open transaction.** A worker can pick the task up
   before the transaction commits, read nothing, and exit. Use
   :func:`enqueue_after_commit`, which holds the task on the session and only
   dispatches it once the surrounding transaction has committed (and drops it
   on rollback).
2. **Dispatch is best effort; the database is the source of truth.** Pending
   refunds, transfers and webhook events are durable rows. If the broker is
   down, ``reconcile_pending_work`` (Celery beat) re-dispatches anything that
   stays pending for too long.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("workers")

_PENDING_KEY = "pending_tasks"


def enqueue(task, *args, **kwargs) -> None:  # noqa: ANN001
    """Dispatch a Celery task immediately (use only outside a transaction).

    In mock (development) mode we execute inline so the demo works even if the
    worker container is not running. Otherwise we always defer to Celery.
    """
    if settings.mock_payments_enabled:
        try:
            task.apply(args=args, kwargs=kwargs)
        except Exception:  # noqa: BLE001
            logger.exception("task.inline_failed", task=task.name)
        return
    try:
        task.delay(*args, **kwargs)
    except Exception:  # noqa: BLE001 - the reconciliation sweeper recovers durable work
        logger.exception("task.enqueue_failed", task=task.name)


def enqueue_after_commit(session: Any, task, *args, **kwargs) -> None:  # noqa: ANN001
    """Dispatch ``task`` once ``session``'s current transaction commits.

    Accepts a sync ``Session`` or an ``AsyncSession``.
    """
    sync_session: Session = getattr(session, "sync_session", session)
    sync_session.info.setdefault(_PENDING_KEY, []).append((task, args, kwargs))


@event.listens_for(Session, "after_commit")
def _dispatch_pending(session: Session) -> None:
    pending = session.info.pop(_PENDING_KEY, None)
    if not pending:
        return
    for task, args, kwargs in pending:
        enqueue(task, *args, **kwargs)


@event.listens_for(Session, "after_rollback")
def _discard_pending(session: Session) -> None:
    dropped = session.info.pop(_PENDING_KEY, None)
    if dropped:
        logger.info("task.discarded_on_rollback", count=len(dropped))


__all__ = ["enqueue", "enqueue_after_commit"]
