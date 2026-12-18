# 0006 — Append-only ledger, derived balances

## Context

Payments, transfers, fees, and refunds must be auditable. Updating a balance column in
place loses history and makes reconciliation with Stripe difficult.

## Decision

Every money movement is an immutable `ledger_entries` row with a signed amount. A
database trigger rejects `UPDATE` and `DELETE`. Balances are derived by summing entries;
they are not stored as mutable fields.

## Consequences

- Per completed booking, `CHARGE + TRANSFER + PLATFORM_FEE = 0`.
- Refunds are compensating entries, never edits.
- Reconciliation can replay history and compare it with provider reports.
- Queries aggregate rows; indexes on `booking_id`, `vendor_id`, and `entry_type` keep
  this fast at marketplace scale.
- Corrections require new entries, which is the intended audit behaviour.

## Alternatives considered

- **Mutable balances** — fast reads, but no audit trail and race-prone.
- **Event sourcing for the whole domain** — more machinery than needed; the ledger is
  the only place that truly requires immutability.
- **Double-entry accounts table** — equivalent, but heavier than signed entries for a
  single-currency marketplace.
