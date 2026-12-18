"""Payment-safety hardening.

- webhook_events.updated_at: lets the reconciliation sweeper reclaim only
  *stale* PROCESSING rows instead of every in-flight event.
- payments.checkout_session_id: unique index, webhooks match on it.
- Ledger natural key treats NULL reference_id as equal (NULLS NOT DISTINCT),
  so idempotent writes without a reference cannot double-count.
- Financial rows can no longer be cascade-deleted with their booking.
- Partial indexes for the sweeper's PENDING lookups.

Revision ID: 0002_hardening
Revises: 0001_initial
"""

from __future__ import annotations

from alembic import op

revision = "0002_hardening"
down_revision = "0001_initial"
branch_labels = None
depends_on = None

_RESTRICT_FKS = [
    # (table, constraint, column, referenced table, referenced column)
    ("payments", "payments_booking_id_fkey", "booking_id", "bookings", "id"),
    ("transfers", "transfers_booking_id_fkey", "booking_id", "bookings", "id"),
    ("refunds", "refunds_booking_id_fkey", "booking_id", "bookings", "id"),
    ("refunds", "refunds_payment_id_fkey", "payment_id", "payments", "id"),
]


def _set_fk_action(action: str) -> None:
    for table, name, column, ref_table, ref_column in _RESTRICT_FKS:
        op.execute(f"ALTER TABLE {table} DROP CONSTRAINT IF EXISTS {name}")
        op.execute(
            f"ALTER TABLE {table} ADD CONSTRAINT {name} FOREIGN KEY ({column}) "
            f"REFERENCES {ref_table}({ref_column}) ON DELETE {action}"
        )


def upgrade() -> None:
    op.execute(
        "ALTER TABLE webhook_events "
        "ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_webhook_events_status_updated "
        "ON webhook_events(status, updated_at)"
    )

    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_checkout_session_id "
        "ON payments(checkout_session_id) WHERE checkout_session_id IS NOT NULL"
    )

    op.execute("DROP INDEX IF EXISTS uq_ledger_natural_key")
    op.execute(
        "CREATE UNIQUE INDEX uq_ledger_natural_key "
        "ON ledger_entries(booking_id, entry_type, reference_id) NULLS NOT DISTINCT"
    )

    _set_fk_action("RESTRICT")

    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_refunds_pending "
        "ON refunds(updated_at) WHERE status = 'PENDING'"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_transfers_pending "
        "ON transfers(updated_at) WHERE status = 'PENDING'"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_bookings_customer_pending "
        "ON bookings(customer_id) WHERE status = 'PENDING_PAYMENT'"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_bookings_customer_pending")
    op.execute("DROP INDEX IF EXISTS ix_transfers_pending")
    op.execute("DROP INDEX IF EXISTS ix_refunds_pending")
    _set_fk_action("CASCADE")
    op.execute("DROP INDEX IF EXISTS uq_ledger_natural_key")
    op.execute(
        "CREATE UNIQUE INDEX uq_ledger_natural_key "
        "ON ledger_entries(booking_id, entry_type, reference_id)"
    )
    op.execute("DROP INDEX IF EXISTS uq_payments_checkout_session_id")
    op.execute("DROP INDEX IF EXISTS ix_webhook_events_status_updated")
    op.execute("ALTER TABLE webhook_events DROP COLUMN IF EXISTS updated_at")
