# Operations runbook

How to run the marketplace safely in staging and production, and what to do
when something goes wrong. Pair this with the ADRs in [`docs/adr`](adr/README.md).

## 1. Deploying

### Required configuration

The API **refuses to start** outside `APP_ENV=development` unless every item
below is set. This is deliberate: each missing value has caused, or could
cause, real money loss or a data leak.

| Setting | Why |
|---|---|
| `PAYMENT_PROVIDER=stripe` | The mock provider accepts unsigned webhooks, so anyone could confirm bookings for free. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Payments and webhook signature verification. |
| `RESEND_API_KEY` | Without it, emails (including password-reset links) are not sent. |
| `JWT_SECRET` (32+ random chars, not a `dev-` value) | Token signing. Generate it with `openssl rand -hex 32`. |
| `METRICS_TOKEN` (production) | `/metrics` exposes route-level internals. |

Also set:

- `FORWARDED_ALLOW_IPS` to your load balancer's address or CIDR. Never use `*`:
  it lets clients forge their IP and bypass rate limits.
- `CORS_ORIGINS` to the exact web origin(s).
- `NEXT_PUBLIC_TEST_MODE=false` when building the web image (this is the
  image's default). With `true`, the build shows mock-payment buttons and demo
  credentials.
- `REFRESH_COOKIE_SECURE`: leave it unset. It defaults to Secure in production.
  The site must be served over HTTPS.

Never run `scripts/seed.py` or set `SEED_DEMO_DATA=true` outside development.
The seed refuses to run anyway, because it creates accounts with published
passwords.

### Processes

| Process | Command | Scaling |
|---|---|---|
| API | `entrypoint.sh api` (Gunicorn + Uvicorn) | Horizontal. `GUNICORN_WORKERS` ≈ 2×CPU. |
| Worker | `entrypoint.sh worker` (consumes `default,payments`) | Horizontal. You may run a dedicated pool with `CELERY_QUEUES=payments`. |
| Beat | `entrypoint.sh beat` | **Exactly one** instance. Two beats double-schedule jobs; every job is idempotent, but this wastes work. |
| Migrate | `entrypoint.sh migrate` | Run once per deploy, before new API pods start. |

Put PgBouncer (transaction pooling) in front of Postgres once you run more than
about 4 API pods. Each pod opens up to 30 async connections and each worker up
to 15 sync connections.

### Migrations

- CI runs `alembic check` (models must match migrations) and a full
  `downgrade base` → `upgrade head` round trip.
- Migrations must be backwards compatible with the previous release, because
  old pods keep serving during a rollout. Add columns as nullable or with a
  default first, and remove them a release later.

## 2. Scheduled jobs (Celery beat)

| Job | Every | What it does |
|---|---|---|
| `expire_stale_bookings` | 1 min | Releases unpaid holds after `BOOKING_HOLD_MINUTES`. |
| `auto_complete_bookings` | 15 min | Completes confirmed bookings `AUTO_COMPLETE_GRACE_HOURS` after they end, and creates vendor transfers. |
| `reconcile_pending_work` | 2 min | Re-dispatches work a lost task message left behind: webhooks stuck in `RECEIVED`/`FAILED`, `PROCESSING` rows untouched for 10 min (dead worker), `PENDING` refunds, and `PENDING` transfers for completed bookings. |
| `purge_webhook_payloads` | daily | Redacts raw webhook payloads (customer PII) older than `WEBHOOK_PAYLOAD_RETENTION_DAYS`. |

Background tasks are dispatched only **after** the database transaction
commits, and are discarded if it rolls back (`app/workers/enqueue.py`). The
database rows (refunds, transfers, webhook events) are the source of truth.
If Redis was down when a task was sent, the reconciler recovers it within
minutes. Every task is idempotent.

## 3. Alerts to configure

| Signal | Where | Threshold |
|---|---|---|
| Webhook dead-lettered | log event `webhook.dead`, or `webhook_events.status = 'DEAD'` | any |
| Refund failed permanently | log event `refund.failed_permanently`, or `refunds.status = 'FAILED'` | any |
| Transfer failed | log event `transfer.failed` with `final=true`, or `transfers.status = 'FAILED'` | any |
| Transfer stuck pending | `transfers.status='PENDING'` older than 24 h | any (usually a vendor that never finished onboarding: `transfer.vendor_not_payable`) |
| Amount mismatch | log event `payment.amount_mismatch` | any |
| External refund | log event `refund.external_recorded` | informational: someone refunded in the Stripe dashboard |
| Reconciler activity | log event `reconcile.redispatched` | sustained non-zero means the broker or workers are unhealthy |
| Health | `GET /health` returns 503 | 2 consecutive checks |
| Error rate | Prometheus `http_requests_total{status="5xx"}` | above 1% for 5 min |

Useful SQL:

```sql
-- Work that needs a human
SELECT status, count(*) FROM webhook_events WHERE status IN ('DEAD','FAILED') GROUP BY 1;
SELECT id, booking_id, amount_minor, updated_at FROM refunds   WHERE status = 'FAILED';
SELECT id, booking_id, amount_minor, updated_at FROM transfers WHERE status IN ('FAILED','PENDING')
  AND updated_at < now() - interval '24 hours';

-- Ledger invariant: a completed booking with no refunds nets to zero
SELECT booking_id, sum(amount_minor) FROM ledger_entries GROUP BY 1 HAVING sum(amount_minor) <> 0;
```

A non-zero ledger balance is expected for bookings that are confirmed but not
yet paid out (it equals the held charge). Investigate any non-zero balance on a
`COMPLETED` booking whose transfer is `CREATED`.

## 4. Incident playbooks

**A webhook is `DEAD`.** Read `last_error` in Admin → Webhooks. Fix the cause,
then click *Retry* (or run `scripts/replay_webhook.py <evt_id>`). Handlers are
idempotent, so retrying is always safe.

**A refund is `FAILED`.** Check the Stripe dashboard for the payment intent. If
Stripe did refund it, the `charge.refunded` webhook records it. Otherwise set
the refund back to `PENDING`; the reconciler retries it within 2 minutes.

**A transfer is `FAILED` or stuck in `PENDING`.** Usually the vendor's Connect
account is restricted. Once `account.updated` shows `payouts_enabled`, set the
row to `PENDING` and the reconciler pays it out. Transfers use the charge as
`source_transaction`, so they do not depend on the platform's available
balance.

**Suspected token theft.** Suspending the user invalidates their access on the
next request. Refresh-token reuse already revokes the whole token family
automatically (outside a 30 s `REFRESH_REUSE_GRACE_SECONDS` window that
covers a reload aborting an in-flight refresh). A password reset revokes all
refresh tokens.

**Redis outage.** Login lockout and rate limiting fail open (logged as
`login_throttle.redis_unavailable`). Tasks are not lost: they are re-dispatched
by the reconciler once Redis is back.

## 5. Backups

- Postgres: continuous WAL archiving (PITR) plus a daily base backup. Test a
  restore every quarter. The ledger is append-only (a trigger blocks
  UPDATE/DELETE) and financial rows cannot be cascade-deleted, so a restore
  plus a webhook replay from Stripe reconstructs state.
- Redis holds only broker messages, rate-limit counters and lockouts. It needs
  no backup.

## 6. Security posture

- **Browser sessions.** The access token is held in memory only. The refresh
  token is an `HttpOnly; SameSite=Strict` cookie scoped to `/api/v1/auth`
  (requests with `X-Auth-Transport: cookie`). API clients can still use the
  JSON body flow.
- **Login protection.** Per-IP rate limits plus a per-account lockout
  (`LOGIN_MAX_FAILURES`), with constant-time responses for unknown emails.
- **Password reset links.** They are single-use (bound to the current password
  hash) and expire after `PASSWORD_RESET_TTL_MIN`.
- **Emails.** Every user-supplied value is HTML-escaped. Message bodies are
  never logged outside development.
- **Exposure.** Postgres and Redis are bound to localhost in Compose, and Redis
  requires a password.

## 7. Known risks

- **Next.js 14 advisories.** `npm audit` reports advisories against
  `next@14.2.35` (and its bundled `postcss`) that are fixed only in Next 16, plus
  one against `zod@3` that is fixed in `zod@4`. Both upgrades are major
  versions: React 19, async route `params`, and `middleware.ts` renamed to
  `proxy.ts`. They need their own change and a full e2e run. Mitigations in
  place until then:
  - the image optimizer is disabled (`images.unoptimized`), which removes the
    `/_next/image` remote-code-execution advisories;
  - there are no Server Actions;
  - the only rewrite targets a fixed internal host (`API_PROXY_TARGET`).

  The `Frontend dependency audit` CI job stays red until the upgrade lands.
