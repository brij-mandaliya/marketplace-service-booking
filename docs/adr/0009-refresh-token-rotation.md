# 0009 — Refresh-token rotation with family revocation

## Context

Long-lived refresh tokens are attractive to attackers. A stolen token should not grant
indefinite access, and replay of an old token should be detectable.

## Decision

Issue opaque refresh tokens stored hashed in the database. Each successful refresh
rotates the token: the old row is marked used and a new token is issued in the same
family. Reuse of an already-used token revokes the entire family and forces re-login.

## Consequences

- Access tokens are short-lived JWTs (15 minutes by default); refresh tokens last 30
  days but are single-use.
- The database stores only hashes, so a leak does not expose usable tokens.
- Concurrent refresh requests need care; the implementation commits the family
  revocation before raising so the security action is durable.
- Clients must persist the newest refresh token and replace it atomically.
- Logout revokes the presented token; a compromised device can be cut off family-wide.

## Alternatives considered

- **Long-lived JWT only** — no revocation and a larger blast radius.
- **Refresh token without rotation** — simpler, but replay is undetectable.
- **Short-lived sessions with re-login** — poor UX for a booking product.
