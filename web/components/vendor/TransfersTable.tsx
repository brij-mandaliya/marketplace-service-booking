"use client";

import Link from "next/link";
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
import { useVendorTransfers } from "@/lib/queries/vendor";

const PAGE = 50;
const MAX = 200;

const COLUMNS = [
  { label: "Booking" },
  { label: "Created" },
  { label: "Status" },
  { label: "Amount", align: "right" },
] as const;

export function TransfersTable({ currency = "INR" }: { currency?: string }) {
  const [limit, setLimit] = useState(PAGE);
  const transfersQuery = useVendorTransfers(limit);
  const transfers = transfersQuery.data ?? [];

  return (
    <Card>
      <SectionHeading
        title="Transfers"
        description="Your share of each completed booking."
      />
      {transfersQuery.isLoading ? (
        <ListSkeleton label="Loading transfers…" />
      ) : transfersQuery.error ? (
        <Alert tone="error">
          Could not load transfers. {errorMessage(transfersQuery.error, "")}
        </Alert>
      ) : transfers.length === 0 ? (
        <EmptyState
          title="No transfers yet"
          description="A transfer is created when a booking is completed."
        />
      ) : (
        <>
          <DataTable columns={COLUMNS}>
            {transfers.map((transfer) => (
              <tr key={transfer.id}>
                <Td label="Booking">
                  <Link
                    href={`/bookings/${transfer.booking_id}`}
                    className="font-semibold hover:underline"
                  >
                    <Ref id={transfer.booking_id} />
                  </Link>
                </Td>
                <Td label="Created" className="text-ink-600">
                  {formatDateTime(transfer.created_at)}
                </Td>
                <Td label="Status">
                  <StatusBadge status={transfer.status} />
                </Td>
                <Td
                  label="Amount"
                  align="right"
                  className="font-bold tabular-nums text-ink-950"
                >
                  {formatMoney(transfer.amount_minor, currency)}
                </Td>
              </tr>
            ))}
          </DataTable>
          <LoadMoreButton
            hasMore={transfers.length >= limit && limit < MAX}
            loading={transfersQuery.isFetching}
            onClick={() => setLimit((value) => Math.min(value + PAGE, MAX))}
            label="Load more transfers"
          />
        </>
      )}
    </Card>
  );
}
