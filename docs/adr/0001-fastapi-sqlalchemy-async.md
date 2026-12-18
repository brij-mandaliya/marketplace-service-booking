# 0001 — FastAPI with SQLAlchemy 2.0 async and Alembic

## Context

The marketplace is I/O-bound: every request touches PostgreSQL, Redis, or Stripe.
The team wants typed request/response models, generated OpenAPI docs, and a migration
path that is safe to run in production.

## Decision

Use FastAPI for the HTTP layer, SQLAlchemy 2.0 in async mode with `asyncpg` for
request paths, and Alembic for schema migrations. Celery uses the synchronous
`psycopg` driver because worker tasks are not async.

## Consequences

- Request handlers are `async def` and never block on network calls.
- Pydantic v2 models are the single source of validation and documentation.
- All schema changes are explicit migrations; `create_all()` is never used outside
  tests.
- Two database URLs (`DATABASE_URL`, `DATABASE_URL_SYNC`) must stay in sync.

## Alternatives considered

- **Django + DRF** — batteries included, but heavier and less natural for async
  Stripe/webhook workloads.
- **Flask** — simple, but no built-in validation, dependency injection, or OpenAPI.
- **SQLModel** — convenient, but less mature for complex queries, enums, and
  database-specific constraints.
