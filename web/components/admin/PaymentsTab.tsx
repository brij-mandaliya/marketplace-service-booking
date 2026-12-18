"use client";

import { useState } from "react";

import {
  Alert,
  Card,
  DataTable,
  EmptyState,
  ListSkeleton,
  LoadMoreButton,
  Ref,
  SectionHeading,
  StatusBadge,
  Td,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  ADMIN_MAX_LIMIT,
  ADMIN_PAGE_SIZE,
  useAdminPayments,
} from "@/lib/queries/admin";

const COLUMNS = [
  { label: "Payment" },
  { label: "Booking" },
  { label: "Provider" },
  { label: "Status" },
  { label: "Created" },
  { label: "Amount", align: "right" },
] as const;

export function PaymentsTab() {
  const [limit, setLimit] = useState(ADMIN_PAGE_SIZE);
  const query = useAdminPayments(limit, true);
  const rows = query.data ?? [];

  return (
    <Card>
      <SectionHeading
        title="Payments"
        description="Every checkout attempt across providers."
      />
      {query.isLoading ? (
        <ListSkeleton label="Loading payments…" />
      ) : query.error ? (
        <Alert tone="error">
          Could not load payments. {errorMessage(query.error, "")}
        </Alert>
      ) : rows.length === 0 ? (
        <EmptyState title="No payments recorded" />
      ) : (
        <>
          <DataTable columns={COLUMNS}>
            {rows.map((payment) => (
              <tr key={payment.id}>
                <Td label="Payment">
                  <Ref id={payment.id} />
                </Td>
                <Td label="Booking">
                  <Ref id={payment.booking_id} />
                </Td>
                <Td label="Provider" className="capitalize text-ink-600">
                  {payment.provider}
                </Td>
                <Td label="Status">
                  <div>
                    <StatusBadge status={payment.status} />
                    {payment.failure_reason ? (
                      <p className="mt-1 max-w-[240px] text-xs text-red-700">
                        {payment.failure_reason}
                      </p>
                    ) : null}
                  </div>
                </Td>
                <Td label="Created" className="text-ink-600">
                  {formatDateTime(payment.created_at)}
                </Td>
                <Td
                  label="Amount"
                  align="right"
                  className="font-bold tabular-nums text-ink-950"
                >
                  {formatMoney(payment.amount_minor, payment.currency)}
                </Td>
              </tr>
            ))}
          </DataTable>
          <LoadMoreButton
            hasMore={rows.length >= limit && limit < ADMIN_MAX_LIMIT}
            loading={query.isFetching}
            onClick={() =>
              setLimit((value) => Math.min(value + ADMIN_PAGE_SIZE, ADMIN_MAX_LIMIT))
            }
            label="Load more payments"
          />
        </>
      )}
    </Card>
  );
}
