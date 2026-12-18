"""initial schema

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-08
"""

from __future__ import annotations

from alembic import op

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


ENUMS = {
    "user_role": ("CUSTOMER", "VENDOR", "ADMIN"),
    "user_status": ("ACTIVE", "SUSPENDED"),
    "onboarding_status": ("PENDING", "INCOMPLETE", "ACTIVE", "RESTRICTED"),
    "booking_status": (
        "PENDING_PAYMENT",
        "CONFIRMED",
        "COMPLETED",
        "EXPIRED",
        "CANCELLED_BY_CUSTOMER",
        "CANCELLED_BY_VENDOR",
        "REFUNDED",
    ),
    "payment_status": (
        "CREATED",
        "SUCCEEDED",
        "FAILED",
        "REFUNDED",
        "PARTIALLY_REFUNDED",
    ),
    "transfer_status": ("PENDING", "CREATED", "REVERSED", "FAILED"),
    "refund_status": ("PENDING", "SUCCEEDED", "FAILED"),
    "ledger_entry_type": (
        "CHARGE",
        "PLATFORM_FEE",
        "VENDOR_EARNING",
        "TRANSFER",
        "REFUND",
        "TRANSFER_REVERSAL",
        "PLATFORM_FEE_REVERSAL",
        "PAYOUT",
    ),
    "webhook_status": ("RECEIVED", "PROCESSING", "PROCESSED", "FAILED", "DEAD"),
}


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")

    for name, values in ENUMS.items():
        literals = ", ".join(f"'{v}'" for v in values)
        op.execute(f"CREATE TYPE {name} AS ENUM ({literals})")

    op.execute(
        """
        CREATE TABLE users (
            id uuid PRIMARY KEY,
            email varchar(255) NOT NULL,
            password_hash varchar(255) NOT NULL,
            full_name varchar(120) NOT NULL,
            role user_role NOT NULL DEFAULT 'CUSTOMER',
            status user_status NOT NULL DEFAULT 'ACTIVE',
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_users_email UNIQUE (email)
        )
        """
    )

    op.execute(
        """
        CREATE TABLE refresh_tokens (
            id uuid PRIMARY KEY,
            user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            token_hash varchar(64) NOT NULL,
            family_id uuid NOT NULL,
            expires_at timestamptz NOT NULL,
            revoked_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_refresh_tokens_token_hash UNIQUE (token_hash)
        )
        """
    )
    op.execute("CREATE INDEX ix_refresh_tokens_user_id ON refresh_tokens(user_id)")
    op.execute("CREATE INDEX ix_refresh_tokens_family_id ON refresh_tokens(family_id)")

    op.execute(
        """
        CREATE TABLE vendor_profiles (
            user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            display_name varchar(120) NOT NULL,
            bio text,
            stripe_account_id varchar(64),
            onboarding_status onboarding_status NOT NULL DEFAULT 'PENDING',
            payouts_enabled boolean NOT NULL DEFAULT false,
            approved_by_admin boolean NOT NULL DEFAULT false,
            commission_bps integer,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_vendor_profiles_stripe_account_id UNIQUE (stripe_account_id)
        )
        """
    )

    op.execute(
        """
        CREATE TABLE services (
            id uuid PRIMARY KEY,
            vendor_id uuid NOT NULL REFERENCES vendor_profiles(user_id) ON DELETE CASCADE,
            category varchar(60) NOT NULL,
            title varchar(160) NOT NULL,
            description text NOT NULL DEFAULT '',
            duration_minutes integer NOT NULL,
            price_minor bigint NOT NULL,
            currency varchar(3) NOT NULL DEFAULT 'INR',
            is_active boolean NOT NULL DEFAULT true,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ck_services_duration_positive CHECK (duration_minutes > 0),
            CONSTRAINT ck_services_price_minimum CHECK (price_minor >= 100)
        )
        """
    )
    op.execute("CREATE INDEX ix_services_vendor_id ON services(vendor_id)")
    op.execute("CREATE INDEX ix_services_category ON services(category)")
    op.execute("CREATE INDEX ix_services_price_minor ON services(price_minor)")
    op.execute("CREATE INDEX ix_services_is_active ON services(is_active)")

    op.execute(
        """
        CREATE TABLE availability_rules (
            id uuid PRIMARY KEY,
            vendor_id uuid NOT NULL REFERENCES vendor_profiles(user_id) ON DELETE CASCADE,
            weekday smallint NOT NULL,
            start_time time NOT NULL,
            end_time time NOT NULL,
            timezone varchar(64) NOT NULL DEFAULT 'UTC',
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ck_availability_rules_time_range_valid CHECK (end_time > start_time),
            CONSTRAINT ck_availability_rules_weekday_valid CHECK (weekday >= 0 AND weekday <= 6)
        )
        """
    )
    op.execute("CREATE INDEX ix_availability_rules_vendor_id ON availability_rules(vendor_id)")

    op.execute(
        """
        CREATE TABLE availability_exceptions (
            id uuid PRIMARY KEY,
            vendor_id uuid NOT NULL REFERENCES vendor_profiles(user_id) ON DELETE CASCADE,
            date date NOT NULL,
            is_blocked boolean NOT NULL DEFAULT true,
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_vendor_date UNIQUE (vendor_id, date)
        )
        """
    )
    op.execute(
        "CREATE INDEX ix_availability_exceptions_vendor_id ON availability_exceptions(vendor_id)"
    )

    op.execute(
        """
        CREATE TABLE bookings (
            id uuid PRIMARY KEY,
            customer_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
            vendor_id uuid NOT NULL REFERENCES vendor_profiles(user_id) ON DELETE RESTRICT,
            service_id uuid NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
            starts_at timestamptz NOT NULL,
            ends_at timestamptz NOT NULL,
            status booking_status NOT NULL DEFAULT 'PENDING_PAYMENT',
            expires_at timestamptz,
            price_minor bigint NOT NULL,
            currency varchar(3) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ck_bookings_time_range_valid CHECK (ends_at > starts_at)
        )
        """
    )
    op.execute("CREATE INDEX ix_bookings_customer_id ON bookings(customer_id)")
    op.execute("CREATE INDEX ix_bookings_vendor_id ON bookings(vendor_id)")
    op.execute("CREATE INDEX ix_bookings_status ON bookings(status)")
    op.execute("CREATE INDEX ix_bookings_vendor_starts ON bookings(vendor_id, starts_at)")
    op.execute(
        """
        ALTER TABLE bookings ADD CONSTRAINT no_overlapping_bookings
        EXCLUDE USING gist (
            vendor_id WITH =,
            tstzrange(starts_at, ends_at, '[)') WITH &&
        ) WHERE (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED'))
        """
    )

    op.execute(
        """
        CREATE TABLE payments (
            id uuid PRIMARY KEY,
            booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
            provider varchar(20) NOT NULL DEFAULT 'stripe',
            checkout_session_id varchar(255),
            payment_intent_id varchar(255),
            amount_minor bigint NOT NULL,
            currency varchar(3) NOT NULL,
            status payment_status NOT NULL DEFAULT 'CREATED',
            failure_reason text,
            idempotency_key varchar(128) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_payments_payment_intent_id UNIQUE (payment_intent_id),
            CONSTRAINT uq_payments_idempotency_key UNIQUE (idempotency_key)
        )
        """
    )
    op.execute("CREATE INDEX ix_payments_booking_id ON payments(booking_id)")

    op.execute(
        """
        CREATE TABLE transfers (
            id uuid PRIMARY KEY,
            booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
            vendor_id uuid NOT NULL REFERENCES vendor_profiles(user_id) ON DELETE RESTRICT,
            amount_minor bigint NOT NULL,
            provider_transfer_id varchar(255),
            status transfer_status NOT NULL DEFAULT 'PENDING',
            idempotency_key varchar(128) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_transfers_provider_transfer_id UNIQUE (provider_transfer_id),
            CONSTRAINT uq_transfers_idempotency_key UNIQUE (idempotency_key)
        )
        """
    )
    op.execute("CREATE INDEX ix_transfers_booking_id ON transfers(booking_id)")
    op.execute("CREATE INDEX ix_transfers_vendor_id ON transfers(vendor_id)")

    op.execute(
        """
        CREATE TABLE refunds (
            id uuid PRIMARY KEY,
            payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
            booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
            amount_minor bigint NOT NULL,
            reason text NOT NULL DEFAULT '',
            status refund_status NOT NULL DEFAULT 'PENDING',
            provider_refund_id varchar(255),
            idempotency_key varchar(128) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_refunds_provider_refund_id UNIQUE (provider_refund_id),
            CONSTRAINT uq_refunds_idempotency_key UNIQUE (idempotency_key)
        )
        """
    )
    op.execute("CREATE INDEX ix_refunds_payment_id ON refunds(payment_id)")
    op.execute("CREATE INDEX ix_refunds_booking_id ON refunds(booking_id)")

    op.execute(
        """
        CREATE TABLE ledger_entries (
            id bigserial PRIMARY KEY,
            booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
            vendor_id uuid REFERENCES vendor_profiles(user_id) ON DELETE RESTRICT,
            entry_type ledger_entry_type NOT NULL,
            amount_minor bigint NOT NULL,
            currency varchar(3) NOT NULL,
            reference_id varchar(255),
            created_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX ix_ledger_entries_booking_id ON ledger_entries(booking_id)")
    op.execute("CREATE INDEX ix_ledger_entries_vendor_id ON ledger_entries(vendor_id)")
    op.execute("CREATE INDEX ix_ledger_entries_entry_type ON ledger_entries(entry_type)")
    op.execute(
        """
        CREATE UNIQUE INDEX uq_ledger_natural_key
        ON ledger_entries(booking_id, entry_type, reference_id)
        """
    )
    op.execute(
        """
        CREATE FUNCTION prevent_ledger_mutation() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'ledger_entries is append-only';
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE TRIGGER ledger_entries_immutable
        BEFORE UPDATE OR DELETE ON ledger_entries
        FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation()
        """
    )

    op.execute(
        """
        CREATE TABLE webhook_events (
            id uuid PRIMARY KEY,
            provider varchar(20) NOT NULL DEFAULT 'stripe',
            provider_event_id varchar(255) NOT NULL,
            event_type varchar(100) NOT NULL,
            payload jsonb NOT NULL,
            status webhook_status NOT NULL DEFAULT 'RECEIVED',
            attempts integer NOT NULL DEFAULT 0,
            last_error text,
            received_at timestamptz NOT NULL DEFAULT now(),
            processed_at timestamptz,
            CONSTRAINT uq_provider_event UNIQUE (provider, provider_event_id)
        )
        """
    )
    op.execute(
        "CREATE INDEX ix_webhook_events_provider_event_id ON webhook_events(provider_event_id)"
    )
    op.execute("CREATE INDEX ix_webhook_events_event_type ON webhook_events(event_type)")

    op.execute(
        """
        CREATE TABLE audit_logs (
            id bigserial PRIMARY KEY,
            actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
            action varchar(80) NOT NULL,
            entity varchar(40) NOT NULL,
            entity_id varchar(64) NOT NULL,
            metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
            created_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX ix_audit_logs_actor_id ON audit_logs(actor_id)")
    op.execute("CREATE INDEX ix_audit_logs_action ON audit_logs(action)")
    op.execute("CREATE INDEX ix_audit_logs_created_at ON audit_logs(created_at)")

    op.execute(
        """
        CREATE TABLE platform_settings (
            id integer PRIMARY KEY,
            default_commission_bps integer NOT NULL DEFAULT 1500,
            updated_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("INSERT INTO platform_settings (id, default_commission_bps) VALUES (1, 1500)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS platform_settings")
    op.execute("DROP TABLE IF EXISTS audit_logs")
    op.execute("DROP TABLE IF EXISTS webhook_events")
    op.execute("DROP TRIGGER IF EXISTS ledger_entries_immutable ON ledger_entries")
    op.execute("DROP FUNCTION IF EXISTS prevent_ledger_mutation")
    op.execute("DROP TABLE IF EXISTS ledger_entries")
    op.execute("DROP TABLE IF EXISTS refunds")
    op.execute("DROP TABLE IF EXISTS transfers")
    op.execute("DROP TABLE IF EXISTS payments")
    op.execute("ALTER TABLE bookings DROP CONSTRAINT IF EXISTS no_overlapping_bookings")
    op.execute("DROP TABLE IF EXISTS bookings")
    op.execute("DROP TABLE IF EXISTS availability_exceptions")
    op.execute("DROP TABLE IF EXISTS availability_rules")
    op.execute("DROP TABLE IF EXISTS services")
    op.execute("DROP TABLE IF EXISTS vendor_profiles")
    op.execute("DROP TABLE IF EXISTS refresh_tokens")
    op.execute("DROP TABLE IF EXISTS users")
    for name in reversed(list(ENUMS)):
        op.execute(f"DROP TYPE IF EXISTS {name}")
    op.execute("DROP EXTENSION IF EXISTS btree_gist")
