# 0005 — Store money as integer minor units

## Context

Floating-point money produces rounding drift, especially when splitting a charge into
a vendor share and a platform fee and then reversing a refund.

## Decision

Every monetary value is stored and transported as an integer in the currency's minor
unit (paise, cents). Formatting happens only at the presentation boundary.

## Consequences

- Splits are exact: `vendor_share + platform_fee == price` by construction.
- Rounding remainders are assigned deterministically to the platform.
- API clients must send `price_minor` (e.g. `149900` for ₹1,499.00), not floats.
- Currency must always travel with the amount; there is no implicit global currency.

## Alternatives considered

- **Floats** — rejected; drift is unacceptable for ledgers and refunds.
- **`Decimal` in the database** — workable, but adds driver and JSON-serialization
  friction. Integer minor units are simpler and Stripe-native.
