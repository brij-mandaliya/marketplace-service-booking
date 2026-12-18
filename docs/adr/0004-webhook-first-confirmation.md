# 0004 — Webhook-first confirmation

## Context

Checkout redirects are user-controlled. A customer can close the tab, spoof a return
URL, or lose connectivity after paying. Granting access on redirect would create
unpaid confirmed bookings.

## Decision

Only a verified, idempotent provider webhook can move a booking from
`PENDING_PAYMENT` to `CONFIRMED`. The success redirect is informational; the booking
page polls until the webhook lands.

## Consequences

- Webhook signature verification is mandatory and happens before JSON parsing.
- Events are deduplicated by `(provider, provider_event_id)` in the database.
- Handlers are idempotent and safe to retry.
- If webhooks are delayed, the customer sees a "confirming payment" state instead of
  a broken success page.
- Local development needs the Stripe CLI or a tunnel; `mock` mode bypasses this.

## Alternatives considered

- **Confirm on redirect** — fast but insecure and unreliable.
- **Poll the provider from the client** — leaks provider details and still needs a
  trusted server-side check.
- **Confirm on both redirect and webhook** — duplicated logic and race conditions.
