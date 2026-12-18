# 0002 — Stripe Connect Express behind a provider protocol

## Context

The marketplace must onboard vendors, collect customer payments, take a commission,
and pay vendors later. The provider must support India-relevant payout flows while
remaining replaceable.

## Decision

Use Stripe Connect **Express** accounts, wrapped in a small `PaymentProvider` protocol
with `stripe` and `mock` implementations. Application code depends on the protocol,
not the Stripe SDK.

## Consequences

- Express keeps KYC, tax forms, and payout UI inside Stripe, reducing compliance scope.
- The `mock` adapter enables offline demos, unit tests, and CI without credentials.
- Stripe-specific fields (`stripe_account_id`, `payment_intent_id`) exist on models,
  so a future provider needs a mapping layer rather than a rewrite.
- Webhook handlers are provider-specific at the edge and translate into domain events.

## Alternatives considered

- **Razorpay Route** — strong India coverage, but a smaller international footprint and
  a different split model. Deferred behind the provider protocol.
- **Stripe destination charges** — simpler, but ties the platform fee to the charge and
  makes later transfers and reversals less flexible.
- **Manual bank transfers** — operationally expensive and impossible to reconcile.
