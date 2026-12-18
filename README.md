# Service Booking Marketplace

A production-shaped marketplace where customers book time-based local services and
vendors get paid automatically after delivery. The platform holds the money, takes a
configurable commission, and moves the vendor's share with Stripe Connect **separate
charges and transfers**.

The repository is a full-stack monorepo:

- **Backend** — FastAPI, SQLAlchemy 2.0 (async), PostgreSQL, Redis, Celery.
- **Frontend** — Next.js 14 App Router, TypeScript, Tailwind CSS, TanStack Query,
  React Hook Form + Zod.
- **Payments** — Stripe Connect Express in production, plus a first-class `mock`
  provider so the whole flow works offline with no credentials.
- **Ops** — Docker Compose with API, worker, beat, PostgreSQL, Redis, and the web app.

---

## Table of contents

1. [What it does](#what-it-does)
2. [Architecture](#architecture)
3. [Quick start with Docker](#quick-start-with-docker)
4. [Demo accounts](#demo-accounts)
5. [Local development without Docker](#local-development-without-docker)
6. [Payment modes and Stripe setup](#payment-modes-and-stripe-setup)
7. [Booking, commission and refund rules](#booking-commission-and-refund-rules)
8. [API overview](#api-overview)
9. [Testing](#testing)
10. [Docker operations](#docker-operations)
11. [Project structure](#project-structure)
12. [Production checklist](#production-checklist)
13. [Further documentation](#further-documentation)
14. [Known limitations and roadmap](#known-limitations-and-roadmap)

---

## Screenshots

| Public catalog | Service detail with timezone-aware slots |
|---|---|
| ![Catalog](docs/screenshots/01-catalog.png) | ![Service detail](docs/screenshots/03-service-detail.png) |

| Vendor studio | Admin console |
|---|---|
| ![Vendor studio](docs/screenshots/06-vendor-studio.png) | ![Admin console](docs/screenshots/08-admin-console.png) |

More flows are captured in [`docs/screenshots`](docs/screenshots): customer bookings,
mock checkout, confirmed booking, and the vendor completion state.

---

## What it does

**Customers** browse a catalog, see real timezone-aware slots, hold a slot while they
pay, and manage bookings and refunds from one page.

**Vendors** connect a payout account, publish services, maintain weekly availability,
see incoming bookings, mark them complete, and track earnings and transfers.

**Admins** approve vendors, tune the global or per-vendor commission, and inspect
payments, refunds, webhook events, and the append-only audit log.

The hard parts are implemented deliberately:

- **No double bookings.** A PostgreSQL exclusion constraint on
  `tstzrange(starts_at, ends_at)` prevents overlapping bookings for the same vendor,
  with application-level checks and locking as the first line of defence.
- **No lost payments.** Checkout redirects never confirm a booking. Only a verified,
  idempotent webhook event does.
- **No invisible money.** Every charge, transfer, platform fee and refund reversal is
  written to an append-only ledger whose entries sum to zero per completed booking.
- **No surprise payouts.** Transfers are created only after completion, with a refund
  policy that reverses the vendor transfer when the vendor cancels.

---

## Architecture

```text
                       ┌──────────────────────────────┐
                       │      Next.js 14 (App Router) │
                       │  customer / vendor / admin   │
                       └──────────────┬───────────────┘
                                      │ HTTPS + JWT
                       ┌──────────────▼───────────────┐
                       │        FastAPI (Gunicorn)     │
                       │ auth · catalog · bookings     │
                       │ payments · webhooks · admin   │
                       └───┬──────────┬──────────┬────┘
                           │          │          │
                 ┌─────────▼──┐  ┌────▼─────┐  ┌─▼──────────────┐
                 │ PostgreSQL │  │  Redis   │  │ Stripe Connect │
                 │  + ledger  │  │ broker + │  │  Express +     │
                 │  + slots   │  │  limits  │  │  webhooks      │
                 └────────────┘  └────┬─────┘  └────────────────┘
                                      │
                           ┌──────────▼───────────┐
                           │ Celery worker + beat │
                           │ webhooks · transfers │
                           │ refunds · expiry     │
                           └──────────────────────┘
```

### Tech stack

| Layer | Choice | Why |
|---|---|---|
| API | FastAPI + Pydantic v2 | Async I/O, typed schemas, OpenAPI for free |
| ORM / DB | SQLAlchemy 2.0 async + PostgreSQL 16 | Transactions, enums, exclusion constraints, JSONB |
| Migrations | Alembic | Explicit, reviewable schema changes; never `create_all` in prod |
| Jobs | Celery + Redis | Webhooks, transfers, refunds, expiry, retries, scheduled work |
| Auth | JWT access + rotating opaque refresh | Short-lived access, revocable single-use refresh families |
| Payments | Stripe Connect Express + mock adapter | KYC/payouts stay in Stripe; offline demos need no credentials |
| Frontend | Next.js 14 App Router + TypeScript | Server components, standalone Docker output, typed UI |
| UI data | TanStack Query + RHF + Zod | Cache/invalidation for mutations, schema-validated forms |
| Styling | Tailwind CSS | Fast, consistent UI without a component library dependency |
| Ops | Docker Compose + Gunicorn/Uvicorn | One image per process, local parity with production topology |

### Payment lifecycle

```text
Customer                     API                        Stripe / worker
   │                          │                              │
   │ POST /bookings           │                              │
   ├─────────────────────────►│ create PENDING_PAYMENT       │
   │                          │ lock slot, create payment    │
   │  checkout_url            │                              │
   │◄─────────────────────────┤                              │
   │ pay on Stripe Checkout   │                              │
   ├─────────────────────────────────────────────────────────►
   │                          │  webhook: checkout.completed │
   │                          │◄─────────────────────────────┤
   │                          │ verify signature + dedupe    │
   │                          │ mark CONFIRMED, write ledger │
   │                          │ enqueue confirmation email   │
   │ vendor completes service │                              │
   │                          │ POST /bookings/{id}/complete │
   │                          ├─────────────────────────────►│
   │                          │  transfer vendor share       │
   │                          │  write TRANSFER + FEE        │
   │                          │                              │
   │ cancel (policy refund)   │                              │
   │                          │ refund charge, reverse share │
   │                          │◄────────────────────────────►│
```

### Money and ledger

Amounts are integer **minor units** (paise/cents). For a completed booking:

| Entry | Signed amount | Meaning |
|---|---:|---|
| `CHARGE` | `+price` | Customer was charged |
| `TRANSFER` | `-vendor_share` | Vendor paid out |
| `PLATFORM_FEE` | `-platform_fee` | Platform revenue |
| **Sum** | **0** | Money is fully accounted for |

A database trigger rejects updates and deletes on `ledger_entries`, so history cannot
be rewritten. Refunds add compensating entries; they never mutate existing ones.

---

## Quick start with Docker

Requirements: Docker Engine 24+ and Docker Compose v2.

```bash
git clone <repository-url>
cd service-booking
docker compose up --build
```

On first boot the `migrate` container applies Alembic migrations and seeds demo data.
The API starts only after migrations succeed. Wait for:

```text
service-booking-api   | [entrypoint] starting Gunicorn
service-booking-web   | ▲ Next.js 14
```

Then open:

| URL | What |
|---|---|
| <http://localhost:3156> | Marketplace UI |
| <http://localhost:8200/docs> | OpenAPI / Swagger UI (development only) |
| <http://localhost:8200/health> | Liveness + DB/Redis checks |
| <http://localhost:8200/metrics> | Prometheus metrics (bearer `METRICS_TOKEN` when set) |

The default stack uses `PAYMENT_PROVIDER=mock`, so no Stripe account is needed.
A yellow **Test mode** banner is shown in the UI.

Stop the stack with `docker compose down`. Add `-v` to delete the database volume and
start from scratch.

> Ports `3156` (web), `8200` (API), `5432` (Postgres), and `6379` (Redis) can be
> overridden with `WEB_PORT`, `API_PORT`, `POSTGRES_PORT`, and `REDIS_PORT` in `.env`.
> Postgres and Redis are bound to `127.0.0.1` only, and Redis requires
> `REDIS_PASSWORD`.

---

## Demo accounts

Seeded by `scripts/seed.py` (`SEED_DEMO_DATA=true` by default in Compose):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@marketplace.dev` | `Admin123!` |
| Vendor 1 — Aarti Home Services | `vendor1@marketplace.dev` | `Vendor123!` |
| Vendor 2 — Rohan Fitness Studio | `vendor2@marketplace.dev` | `Vendor123!` |
| Customer 1 — Priya Sharma | `customer1@marketplace.dev` | `Customer123!` |
| Customer 2 — Karan Mehta | `customer2@marketplace.dev` | `Customer123!` |

Suggested walkthrough:

1. Log in as `customer1`, open a service, pick a slot, and pay on the mock checkout.
2. Log in as the matching vendor, open **Vendor studio**, and mark the booking
   **Complete**. Check **Transfers** for the vendor share.
3. Log in as `admin` and inspect **Payments**, **Refunds**, **Webhooks**, and the
   **Audit log**. Try changing a commission.
4. As a customer, cancel a confirmed booking and watch the refund policy apply.

---

## Local development without Docker

### Prerequisites

- Python 3.12 (3.10+ works; Docker uses 3.12)
- [uv](https://docs.astral.sh/uv/) for backend dependencies
- Node.js 20+ and npm
- PostgreSQL 16 and Redis 7 (local services or containers)

```bash
# 1. Backend dependencies
uv sync

# 2. Configuration
cp .env.example .env
# Point DATABASE_URL / DATABASE_URL_SYNC / REDIS_URL at your local services.

# 3. Schema + demo data
uv run alembic upgrade head
uv run python scripts/seed.py

# 4. API (terminal 1)
uv run uvicorn app.main:app --reload --port 8000

# 5. Worker + beat (terminals 2 and 3)
# The worker must consume both queues: money-moving tasks run on "payments".
uv run celery -A app.workers.celery_app:celery_app worker -Q default,payments -l info
uv run celery -A app.workers.celery_app:celery_app beat -l info

# 6. Frontend (terminal 4)
cd web
cp .env.example .env.local
# For the mock-payment demo, set NEXT_PUBLIC_TEST_MODE=true in .env.local
npm install
npm run dev
```

The frontend calls the API through a same-origin Next.js rewrite (`/api/v1/*`),
so it works from `localhost`, `127.0.0.1`, or a LAN address without CORS setup.
The rewrite target defaults to `http://127.0.0.1:8000`; override it with
`API_PROXY_TARGET` (Compose sets it to `http://api:8000`). Set an absolute
`NEXT_PUBLIC_API_URL` only when you deliberately want the browser to call the
API on a different origin.

Useful backend commands:

```bash
uv run ruff check app tests scripts
uv run ruff format --check app tests scripts
uv run mypy app
uv run pytest tests/unit
```

---

## Payment modes and Stripe setup

### Mock mode (default)

```env
PAYMENT_PROVIDER=mock
```

- Checkout returns a local `/mock-checkout/{booking_id}` page.
- `POST /bookings/{id}/mock-pay` simulates a successful payment intent.
- `POST /vendors/me/mock-onboard` enables payouts instantly.
- Celery tasks are executed inline (`.apply()`) in mock mode so the demo needs no
  worker, but the worker/beat services still run normally in Compose.

Mock mode is for demos and tests only. It trusts unsigned webhooks, so the app
**refuses to start** with `PAYMENT_PROVIDER=mock` unless `APP_ENV=development`, and
the mock endpoints return `404` in any other environment.

### Stripe Connect Express mode

1. Enable **Connect** in the Stripe dashboard (test mode first).
2. Create an Express account platform and copy the secret key.
3. Set the environment:

```env
PAYMENT_PROVIDER=stripe
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_CONNECT_REFRESH_URL=http://localhost:3000/vendor/onboarding/refresh
STRIPE_CONNECT_RETURN_URL=http://localhost:3000/vendor/onboarding/done
```

4. Forward webhooks locally:

```bash
docker compose --profile stripe up stripe-cli
# or, without Docker:
stripe listen --forward-to localhost:8000/webhooks/stripe
```

The CLI prints a `whsec_...` value. Put it in `STRIPE_WEBHOOK_SECRET` and restart the
API. This signing secret is different from a dashboard endpoint secret.

5. Subscribe the endpoint (or the CLI) to:

```text
checkout.session.completed
checkout.session.async_payment_failed
payment_intent.succeeded
payment_intent.payment_failed
charge.refunded
account.updated
transfer.created
transfer.failed
```

### Test cards

| Scenario | Card | Expected result |
|---|---|---|
| Successful payment | `4242 4242 4242 4242` | Booking confirmed by webhook |
| Authentication required | `4000 0025 0000 3155` | 3-D Secure challenge |
| Declined | `4000 0000 0000 0002` | Payment fails, slot released on expiry |
| Insufficient funds | `4000 0000 0000 9995` | Declined |

Use any future expiry, any CVC, and any postal code. Stripe test mode moves no real
money.

### Webhook behaviour

- Signatures are verified before parsing.
- Events are deduplicated by `(provider, provider_event_id)` with a unique constraint.
- Processing is idempotent; duplicate deliveries are accepted and ignored.
- Failures are recorded with attempts and last error and retried with exponential
  backoff by the `retry_failed_events` Celery task.
- Admins can inspect and re-queue events from the admin console.

---

## Booking, commission and refund rules

### Booking statuses

```text
PENDING_PAYMENT ──pay──► CONFIRMED ──vendor completes──► COMPLETED
       │                     │
       ├──expires──► EXPIRED ├──customer cancels──► CANCELLED_BY_CUSTOMER ──► REFUNDED
       └──customer cancels──► CANCELLED_BY_CUSTOMER  (or CANCELLED_BY_VENDOR)
```

Slots are held for `BOOKING_HOLD_MINUTES` (default 15). Expired holds release the
slot; a background task runs every minute. Confirmed bookings that are not completed
are auto-completed after `AUTO_COMPLETE_GRACE_HOURS` (default 2), releasing the vendor
transfer.

### Commission

Commission is stored in **basis points**:

- `DEFAULT_COMMISSION_BPS=1500` → 15%.
- A vendor can have an override (`commission_bps`), otherwise the global setting wins.
- The vendor share and platform fee are computed in integer minor units; the rounding
  remainder always goes to the platform so the ledger stays balanced.
- Admins can update both values from the console.

### Refund policy

| When | Refund |
|---|---|
| Customer cancels more than 24h before start | 100% |
| Customer cancels within 24h of start | 50% |
| Customer cancels after start | 0% |
| Vendor cancels | 100%, and any vendor transfer is reversed |
| Booking expires unpaid | No charge to refund |

Refund operations are idempotent and write compensating ledger entries.

---

## API overview

Base path: `/api/v1`. Full interactive schema at `/docs`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/auth/register` | public | Create customer or vendor |
| `POST` | `/auth/login` | public | Access + rotating refresh token |
| `POST` | `/auth/refresh` | public | Rotate refresh token (reuse revokes family) |
| `POST` | `/auth/logout` | user | Revoke the refresh token |
| `GET` | `/auth/me` | user | Current profile |
| `GET` | `/services` | public | Cursor-paginated catalog with filters |
| `GET` | `/services/{id}` | public | Service detail |
| `GET` | `/services/mine` | vendor | Vendor's services |
| `POST` | `/services` | vendor | Publish a service |
| `PATCH`/`DELETE` | `/services/{id}` | vendor/admin | Update or deactivate |
| `GET` | `/vendors/{id}` | public | Public vendor profile |
| `GET`/`PUT` | `/vendors/me` | vendor | Vendor profile |
| `POST` | `/vendors/me/onboarding-link` | vendor | Stripe Express onboarding |
| `POST` | `/vendors/me/mock-onboard` | vendor | Mock onboarding (mock mode) |
| `GET` | `/vendors/me/earnings` | vendor | Earnings summary |
| `GET` | `/vendors/me/transfers` | vendor | Transfer history |
| `GET`/`PUT` | `/vendors/me/availability` | vendor | Weekly availability |
| `GET` | `/vendors/{id}/slots` | public | Timezone-aware bookable slots |
| `POST` | `/bookings` | customer | Create a pending booking + checkout |
| `GET` | `/bookings` | user | Role-scoped list |
| `GET` | `/bookings/{id}` | participant/admin | Booking detail |
| `POST` | `/bookings/{id}/checkout` | customer | Refresh/create checkout session |
| `POST` | `/bookings/{id}/mock-pay` | customer | Simulate payment (mock mode) |
| `POST` | `/bookings/{id}/cancel` | participant/admin | Policy refund + cancellation |
| `POST` | `/bookings/{id}/complete` | vendor | Complete + create transfer |
| `POST` | `/webhooks/stripe` | Stripe signature | Verified webhook intake |
| `GET` | `/admin/vendors` | admin | Vendor queue |
| `POST` | `/admin/vendors/{id}/approve` | admin | Approve vendor |
| `POST` | `/admin/vendors/{id}/suspend` | admin | Suspend vendor |
| `GET`/`PUT` | `/admin/commission` | admin | Global commission |
| `PUT` | `/admin/vendors/{id}/commission` | admin | Per-vendor commission |
| `GET` | `/admin/payments` | admin | Payment attempts |
| `GET` | `/admin/refunds` | admin | Refunds |
| `GET` | `/admin/webhooks` | admin | Webhook events |
| `POST` | `/admin/webhooks/{id}/retry` | admin | Re-queue an event |
| `GET` | `/admin/audit-logs` | admin | Append-only audit trail |
| `GET` | `/health` | public | DB + Redis health |
| `GET` | `/metrics` | bearer `METRICS_TOKEN` (public if unset, development only) | Prometheus metrics |

Errors follow RFC 7807-style problem details with a `request_id` that is also emitted
as the `X-Request-ID` response header and included in structured logs.

---

## Testing

```bash
# Unit tests — no services required
uv run pytest tests/unit

# Everything except tests marked integration/stripe_live
uv run pytest -m "not integration"

# Integration suite — needs PostgreSQL and Redis
DATABASE_URL=postgresql+asyncpg://marketplace:marketplace@localhost:5432/marketplace \
DATABASE_URL_SYNC=postgresql+psycopg://marketplace:marketplace@localhost:5432/marketplace \
REDIS_URL=redis://localhost:6379/0 \
PAYMENT_PROVIDER=mock \
RATE_LIMIT_ENABLED=false \
RUN_INTEGRATION=1 \
uv run pytest tests/integration

# Lint, types, and schema drift
uv run ruff check .
uv run ruff format --check .
uv run mypy app scripts
uv run alembic check          # ORM models must match the migrations

# Frontend
cd web
npm run lint
npm run typecheck
npm test                      # vitest unit tests
npm run build

# Browser E2E against the running Compose stack (mock mode)
npx playwright install --with-deps chromium   # first time only
npx playwright test
```

The integration suite covers the full flow: concurrent double-booking (exactly one
`201`, one `409`), authorization leaks, mock payment, completion, ledger sum zero,
refund with fee reversal, refresh-token reuse revocation, duplicate webhooks, and
admin views. It also has regression tests for the payment-safety rules:

- late, duplicate, and wrong-amount payments are refunded and the ledger balances
- out-of-order webhooks never regress a captured payment
- refunds made in the Stripe dashboard are recorded
- lost task messages are recovered by the reconciliation sweeper
- a vendor cannot complete a booking before it ends, and a cancel/complete race
  never produces both a refund and a payout
- suspended vendors disappear from the catalog
- slots are bookable in every timezone
- refresh tokens are sent as HttpOnly cookies, reset links are single-use, and
  accounts lock after repeated failed logins

Coverage includes the Celery workers; CI fails below 80%. With the Docker stack running, tests can use the exposed ports:

```bash
DATABASE_URL=postgresql+asyncpg://marketplace:marketplace@localhost:5432/marketplace \
DATABASE_URL_SYNC=postgresql+psycopg://marketplace:marketplace@localhost:5432/marketplace \
REDIS_URL=redis://localhost:6379/0 \
PAYMENT_PROVIDER=mock RATE_LIMIT_ENABLED=false RUN_INTEGRATION=1 \
uv run pytest tests/integration
```

> The test suite truncates application tables. Point it at a disposable database only.

### Load testing

```bash
# Use a disposable stack and disable login rate limits while testing.
RATE_LIMIT_ENABLED=false docker compose up -d --build

uv run locust -f locustfile.py --host http://localhost:8200
# Open http://localhost:8089, e.g. 50 users at 5/s for 5 minutes.
```

`MarketplaceUser` browses, races for slots, pays, and cancels; `AdminUser` polls the
operational views. A `409` under contention is counted as expected, not a failure.
The profile writes to the database, so never run it against production data.

### Quality gates and API collection

- **CI**: `.github/workflows/ci.yml` runs:
  - backend lint, types, `pip-audit`, `alembic check`, a migration round-trip, and
    tests with an 80% coverage floor (with PostgreSQL and Redis services)
  - frontend `npm audit`, lint, typecheck, vitest, and build
  - a gitleaks secret scan
  - Docker image builds with a Trivy scan
  - Playwright E2E against the Compose stack on `main`

  Dependabot (`.github/dependabot.yml`) keeps dependencies current.
- **Pre-commit**: `uv run pre-commit install` enables Ruff, mypy, frontend lint and
  typechecking, and gitleaks on every commit. Run everything with
  `uv run pre-commit run --all-files`.
- **Postman/Bruno**: import
  [`docs/api/marketplace.postman_collection.json`](docs/api/marketplace.postman_collection.json).
  Login requests populate tokens automatically; see
  [`docs/api/README.md`](docs/api/README.md).

---

## Docker operations

```bash
# Rebuild after code changes
docker compose up --build -d

# Logs
docker compose logs -f api worker beat web

# Apply migrations / seed again (both idempotent)
docker compose run --rm migrate
docker compose exec api python scripts/seed.py

# Open a shell in the API container
docker compose exec api bash

# Replay a specific Stripe event
docker compose exec api python scripts/replay_webhook.py <provider_event_id>

# Reset everything (DESTROYS DATA)
docker compose down -v
docker compose up --build
```

Images are built from locally available base tags:

| Image | Tag |
|---|---|
| `python` | `3.12-slim` |
| `node` | `22-alpine` |
| `postgres` | `16-alpine` |
| `redis` | `7-alpine` |

### Environment variables

Compose reads `.env` for interpolation. The most useful settings:

| Variable | Default | Notes |
|---|---|---|
| `APP_ENV` | `development` | Outside development the app refuses to boot without Stripe, Resend and a strong JWT secret; `production` also hides docs and requires `METRICS_TOKEN` |
| `JWT_SECRET` | dev value | **Must** be 32+ random chars outside development |
| `PAYMENT_PROVIDER` | `mock` | `stripe` for real Connect flows; `mock` is development-only |
| `METRICS_TOKEN` | empty | Bearer token for `/metrics` (required in production) |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1` (`10.231.47.10` in Compose; see `COMPOSE_SUBNET`) | Proxies trusted to set `X-Forwarded-For` |
| `LOGIN_MAX_FAILURES` / `LOGIN_LOCKOUT_MINUTES` | `10` / `15` | Per-account lockout |
| `MAX_PENDING_BOOKINGS_PER_CUSTOMER` | `3` | Unpaid holds per customer |
| `REDIS_PASSWORD` | dev value | Compose Redis password |
| `DEFAULT_COMMISSION_BPS` | `1500` | 15% |
| `BOOKING_HOLD_MINUTES` | `15` | Unpaid hold window |
| `AUTO_COMPLETE_GRACE_HOURS` | `2` | Auto-complete after service ends |
| `SLOT_STEP_MINUTES` | `30` | Slot granularity |
| `CORS_ORIGINS` | localhost:3000 | JSON array or comma-separated |
| `RATE_LIMIT_ENABLED` | `true` | Redis-backed rate limits |
| `SEED_DEMO_DATA` | `true` | Seed on the migrate step |
| `GUNICORN_WORKERS` | `2` | API worker processes |
| `CELERY_CONCURRENCY` | `2` | Worker concurrency |
| `NEXT_PUBLIC_API_URL` | `/api/v1` | Same-origin path, proxied by Next.js |
| `API_PROXY_TARGET` | `http://127.0.0.1:8000` | API URL used by the Next.js rewrite |
| `NEXT_PUBLIC_TEST_MODE` | `true` in Compose, `false` in the image | Mock-payment buttons, demo credentials, banner. Never `true` in production |

Generate a production secret with `openssl rand -hex 32`.

---

## Project structure

```text
service-booking/
├── app/
│   ├── core/                 # config, security, logging, errors, rate limits
│   ├── db/                   # SQLAlchemy base, session, model registry
│   ├── modules/
│   │   ├── auth/             # users, JWT, refresh-token families
│   │   ├── vendors/          # profiles, onboarding, earnings
│   │   ├── catalog/          # services
│   │   ├── availability/     # rules, exceptions, slot generation
│   │   ├── bookings/         # state machine, checkout, cancel/complete
│   │   ├── payments/         # Stripe + mock adapters, models
│   │   ├── webhooks/         # signature verification and intake
│   │   ├── ledger/           # commission split and immutable entries
│   │   ├── audit/            # sensitive-action trail
│   │   └── admin/            # operational endpoints
│   ├── services/             # email and other integrations
│   ├── workers/              # Celery app and tasks
│   └── main.py               # app factory, middleware, routers, health
├── alembic/                  # migrations (enums, exclusion constraint, triggers)
├── scripts/
│   ├── seed.py               # idempotent demo data
│   └── replay_webhook.py     # operator tool
├── tests/
│   ├── unit/                 # pure domain tests
│   └── integration/          # real Postgres + Redis flow tests
├── docker/
│   ├── Dockerfile            # multi-stage backend image
│   ├── entrypoint.sh         # api/worker/beat/migrate/seed commands
│   └── gunicorn.conf.py
├── docs/
│   ├── adr/                  # architecture decision records
│   ├── api/                  # Postman collection + usage
│   └── screenshots/          # captured UI flows
├── web/                      # Next.js application + Dockerfile
│   └── e2e/                  # Playwright end-to-end tests
├── .github/workflows/ci.yml  # backend, frontend, docker and E2E jobs
├── locustfile.py             # load profile
├── docker-compose.yml
├── pyproject.toml
└── README.md
```

### Frontend routes

| Route | Purpose |
|---|---|
| `/` | Catalog, search, categories, how it works |
| `/services/[id]` | Service detail, vendor profile, slot picker |
| `/login`, `/register`, `/reset-password` | Auth flows |
| `/mock-checkout/[id]` | Simulated Stripe Checkout |
| `/bookings`, `/bookings/[id]` | Booking list and detail with actions |
| `/vendor` | Vendor studio: onboarding, services, availability, bookings, transfers |
| `/vendor/onboarding/done`, `/vendor/onboarding/refresh` | Stripe Connect return paths |
| `/admin` | Vendor approvals, commissions, payments, refunds, webhooks, audit |

---

## Production checklist

- [ ] Set `APP_ENV=production` and a 32+ character random `JWT_SECRET`.
- [ ] Use managed PostgreSQL with backups and a connection pooler.
- [ ] Use managed Redis with TLS (`rediss://`) and persistence.
- [ ] Set `PAYMENT_PROVIDER=stripe` and real Connect webhook secrets.
- [ ] Register the public webhook endpoint and all events listed above.
- [ ] Leave `SEED_DEMO_DATA=false`.
- [ ] Set `RATE_LIMIT_ENABLED=true` and narrow `CORS_ORIGINS`.
- [ ] Terminate TLS at a reverse proxy or load balancer; forward `X-Forwarded-*`.
- [ ] Run `alembic upgrade head` as a release command, not per API replica.
- [ ] Run exactly one beat instance; scale API and workers horizontally.
- [ ] Ship logs to a central store; set `LOG_JSON=true`.
- [ ] Configure `SENTRY_DSN` and alerting.
- [ ] Back up the ledger and verify the zero-sum invariant in monitoring.
- [ ] Replace the mock checkout route with Stripe-only behaviour.

---

## Further documentation

- [`docs/operations.md`](docs/operations.md) — operational runbook.
- [`docs/adr/`](docs/adr) — architecture decision records (async stack, Stripe Connect
  Express, separate charges and transfers, webhook-first confirmation, minor units,
  append-only ledger, Celery, exclusion constraint, refresh-token rotation).
- [`docs/api/README.md`](docs/api/README.md) — API collection usage.

---

## Known limitations and roadmap

- **Single currency per deployment.** Prices and ledger entries carry a currency, but
  the UI assumes one currency per catalog.
- **No in-app chat or notifications.** Email is optional (Resend); booking events are
  logged when email is not configured. Push/SMS are future work.
- **No file uploads.** Vendor avatars and service images are text/placeholder only;
  object storage is planned.
- **No partial completion or rescheduling.** A booking is cancelled and rebooked.
- **Mock mode executes tasks inline.** This keeps the demo zero-dependency but does not
  exercise the real Celery path; use Stripe + Compose for that.
- **Timezone handling is rule-based.** DST transitions use the IANA zone via the
  slot generator, but there is no per-vendor holiday calendar beyond date exceptions.
- **Playwright covers critical paths.** The E2E suite checks browse → book → pay →
  refund, plus vendor and admin pages; it is not a full visual regression suite.
- **Search is `ILIKE`-based.** A dedicated search index is unnecessary at this scale.
- **Not a payment institution.** The platform model (hold funds, pay vendors later)
  should be reviewed by legal/compliance before handling real money.

### Roadmap

1. Provider-agnostic payment protocol with Razorpay Route adapter.
2. Rescheduling with policy-aware price differences.
3. Vendor payout dashboard with CSV export.
4. Expand Playwright coverage to Stripe test mode and rescheduling.
5. Object storage for media and signed uploads.
6. Multi-currency with per-service currency and FX handling.
7. Notification preferences (email, SMS, push).

---

## License

Copyright (c) 2026 Brij Mandaliya. All Rights Reserved.
This repository is **view only**. You may read the code on GitHub, but you may
not copy, clone, download, run, modify, distribute, sell or use any part of it,
or use it to train AI models, without the owner's written permission.
See [`LICENSE`](LICENSE) for the full terms.
