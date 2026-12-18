# Architecture Decision Records

Short, immutable records of the decisions that shaped this codebase. Each file
follows the same structure: Context, Decision, Consequences, Alternatives considered.

| ADR | Decision |
|---|---|
| [0001](0001-fastapi-sqlalchemy-async.md) | FastAPI + SQLAlchemy 2.0 async + Alembic |
| [0002](0002-stripe-connect-express.md) | Stripe Connect Express behind a provider protocol |
| [0003](0003-separate-charges-and-transfers.md) | Separate charges and transfers |
| [0004](0004-webhook-first-confirmation.md) | Webhook-first confirmation |
| [0005](0005-integer-minor-units.md) | Money as integer minor units |
| [0006](0006-append-only-ledger.md) | Append-only ledger, derived balances |
| [0007](0007-celery-redis.md) | Celery with Redis |
| [0008](0008-exclusion-constraint.md) | Exclusion constraint for double bookings |
| [0009](0009-refresh-token-rotation.md) | Refresh-token rotation with family revocation |
