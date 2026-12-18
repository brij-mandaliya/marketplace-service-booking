# 0008 — Exclusion constraint for double bookings

## Context

Two customers can click "Book" on the same slot at the same time. Application-level
checks alone race unless every path takes the same lock, and future code may forget.

## Decision

Use a PostgreSQL exclusion constraint on the booking table:

```sql
EXCLUDE USING gist (
  vendor_id WITH =,
  tstzrange(starts_at, ends_at, '[)') WITH &&
) WHERE (status IN ('PENDING_PAYMENT', 'CONFIRMED'))
```

The application still checks availability and locks the vendor row first, for a clean
error message and lower contention. The constraint is the final guarantee.

## Consequences

- Concurrent overlapping inserts fail at the database even under a race.
- Cancelled, expired, completed, and refunded bookings do not block future slots.
- The `btree_gist` extension is required.
- The constraint's predicate must be updated if new "active" statuses are added.
- Clients receive a `409` with a useful message rather than a 500.

## Alternatives considered

- **Application-only checks** — simple, but provably racy without a shared lock.
- **Advisory locks per vendor** — workable, but easier to bypass and harder to observe.
- **Separate slot inventory rows** — more bookkeeping and migration overhead.
