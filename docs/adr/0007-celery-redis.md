# 0007 — Celery with Redis

## Context

The system needs asynchronous webhook processing, delayed transfers, refund execution,
booking expiry, auto-completion, email delivery, and periodic retries. The same Redis
instance can also back rate limiting.

## Decision

Use Celery 5 with Redis as both broker and result backend. Celery beat owns the
schedule. API and worker share one image and differ only by entrypoint command.

## Consequences

- Tasks are JSON-serializable and idempotent; each task receives IDs, not ORM objects.
- `task_acks_late` and `reject_on_worker_lost` favour at-least-once delivery, which the
  idempotency keys make safe.
- Beat must run as a single instance; API and workers scale horizontally.
- Redis is a single dependency for cache, rate limits, and queues; production should use
  a managed, TLS-enabled instance.
- Mock mode executes tasks inline to keep the demo credential-free.

## Alternatives considered

- **ARQ** — lighter and async-native, but a smaller ecosystem and fewer operational
  primitives for scheduled jobs.
- **Dramatiq** — solid, but less familiar to most Python teams.
- **Database-backed queue** — avoids Redis, but polling and locking are harder to tune.
