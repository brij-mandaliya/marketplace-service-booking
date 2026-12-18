from __future__ import annotations

from celery import Celery

from app.core.config import settings

celery_app = Celery(
    "service_booking_marketplace",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=[
        "app.workers.tasks_payments",
        "app.workers.tasks_bookings",
        "app.workers.tasks_email",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
    # Results are never read; don't fill Redis with them.
    task_ignore_result=True,
    result_expires=3600,
    # Bound every task so a hung provider call cannot wedge a worker slot.
    task_soft_time_limit=120,
    task_time_limit=180,
    # Money-moving tasks get their own queue so email bursts cannot delay them.
    task_routes={
        "app.workers.tasks_payments.*": {"queue": "payments"},
        "app.workers.tasks_email.*": {"queue": "default"},
        "app.workers.tasks_bookings.*": {"queue": "default"},
    },
    task_default_queue="default",
    beat_schedule={
        "expire-stale-bookings": {
            "task": "app.workers.tasks_bookings.expire_stale_bookings",
            "schedule": 60.0,
        },
        "auto-complete-bookings": {
            "task": "app.workers.tasks_bookings.auto_complete_bookings",
            "schedule": 900.0,
        },
        "reconcile-pending-work": {
            "task": "app.workers.tasks_payments.reconcile_pending_work",
            "schedule": 120.0,
        },
        "purge-webhook-payloads": {
            "task": "app.workers.tasks_payments.purge_webhook_payloads",
            "schedule": 86400.0,
        },
    },
)
