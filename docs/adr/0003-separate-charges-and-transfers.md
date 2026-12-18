# 0003 — Separate charges and transfers

## Context

The platform charges the customer at booking time but should pay the vendor only after
the service is completed. Cancellations must be refundable, and vendor payouts may need
to be reversed.

## Decision

Use Stripe **separate charges and transfers**: the platform creates a PaymentIntent on
its own account, then creates a Transfer to the vendor's connected account after
completion. The platform fee stays on the platform account.

## Consequences

- Funds are held by the platform until completion, matching the product promise.
- Transfers can be delayed, retried, or reversed independently of the charge.
- The platform is merchant of record and must handle refunds and disputes.
- Ledger entries map cleanly: `CHARGE`, `TRANSFER`, `PLATFORM_FEE`.
- Stripe requires the platform account to have sufficient available balance for
  transfers; production needs balance monitoring.

## Alternatives considered

- **Destination charges** — the connected account is merchant of record and the
  platform fee is taken at charge time. Simpler, but payouts happen immediately.
- **Direct charges** — the vendor is merchant of record; the platform cannot easily
  hold funds or issue policy refunds.
