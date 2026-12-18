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
  useAdminRefunds,
} from "@/lib/queries/admin";

const COLUMNS = [
  { label: "Refund" },
  { label: "Booking" },
  { label: "Reason" },
  { label: "Status" },
  { label: "Created" },
  { label: "Amount", align: "right" },
] as const;

export function RefundsTab() {
  const [limit, setLimit] = useState(ADMIN_PAGE_SIZE);
  const query = useAdminRefunds(limit, true);
  const rows = query.data ?? [];

  return (
    <Card>
      <SectionHeading
        title="Refunds"
        description="Policy-driven refunds created by cancellations."
      />
      {query.isLoading ? (
        <ListSkeleton label="Loading refunds…" />
      ) : query.error ? (
        <Alert tone="error">
          Could not load refunds. {errorMessage(query.error, "")}
        </Alert>
      ) : rows.length === 0 ? (
        <EmptyState title="No refunds recorded" />
      ) : (
        <>
          <DataTable columns={COLUMNS}>
            {rows.map((refund) => (
              <tr key={refund.id}>
                <Td label="Refund">
                  <Ref id={refund.id} />
                </Td>
                <Td label="Booking">
                  <Ref id={refund.booking_id} />
                </Td>
                <Td
                  label="Reason"
                  className="text-ink-600 [overflow-wrap:anywhere]"
                >
                  {refund.reason}
                </Td>
                <Td label="Status">
                  <StatusBadge status={refund.status} />
                </Td>
                <Td label="Created" className="text-ink-600">
                  {formatDateTime(refund.created_at)}
                </Td>
                <Td
                  label="Amount"
                  align="right"
                  className="font-bold tabular-nums text-ink-950"
                >
                  {formatMoney(refund.amount_minor)}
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
            label="Load more refunds"
          />
        </>
      )}
    </Card>
  );
}
