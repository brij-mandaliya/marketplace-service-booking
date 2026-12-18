"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";

import { CancelBookingDialog } from "@/components/bookings/CancelBookingDialog";
import {
  Alert,
  Button,
  Card,
  DataTable,
  EmptyState,
  ListSkeleton,
  LoadMoreButton,
  RefreshButton,
  SectionHeading,
  StatusBadge,
  Td,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  canCompleteAt,
  useBookings,
  useCompleteBooking,
} from "@/lib/queries/bookings";
import { queryKeys } from "@/lib/queries/keys";
import { useNow } from "@/lib/use-now";

const COLUMNS = [
  { label: "Service" },
  { label: "When" },
  { label: "Status" },
  { label: "Amount" },
  { label: "Actions", align: "right" },
] as const;

export function IncomingBookings() {
  const queryClient = useQueryClient();
  const bookingsQuery = useBookings("");
  const complete = useCompleteBooking();
  const now = useNow();
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);

  const bookings = useMemo(
    () => bookingsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [bookingsQuery.data],
  );

  return (
    <Card>
      <SectionHeading
        title="Incoming bookings"
        description="Confirm completion after the appointment ends to release your transfer."
        action={
          <RefreshButton
            refreshing={
              bookingsQuery.isFetching &&
              !bookingsQuery.isLoading &&
              !bookingsQuery.isFetchingNextPage
            }
            onClick={() =>
              queryClient.invalidateQueries({
                queryKey: queryKeys.bookings.all,
              })
            }
          />
        }
      />

      {actionError ? (
        <div className="mb-3">
          <Alert tone="error" title="Action failed">
            {actionError}
          </Alert>
        </div>
      ) : null}

      {bookingsQuery.isLoading ? (
        <ListSkeleton label="Loading bookings…" />
      ) : bookingsQuery.error ? (
        <Alert tone="error">
          Could not load bookings. {errorMessage(bookingsQuery.error, "")}
        </Alert>
      ) : bookings.length === 0 ? (
        <EmptyState
          title="No bookings yet"
          description="Publish a service and availability to start receiving bookings."
        />
      ) : (
        <>
          <DataTable columns={COLUMNS}>
            {bookings.map((booking) => (
              <tr key={booking.id}>
                <Td label="Service">
                  <Link
                    href={`/bookings/${booking.id}`}
                    className="font-bold text-ink-950 transition-colors hover:text-brand-700"
                  >
                    {booking.service_title ?? "Service"}
                  </Link>
                  <p className="text-xs tabular-nums text-ink-500">
                    Ref {booking.id.slice(0, 8)}
                  </p>
                </Td>
                <Td label="When" className="text-ink-700">
                  {formatDateTime(booking.starts_at)}
                </Td>
                <Td label="Status">
                  <StatusBadge status={booking.status} />
                </Td>
                <Td
                  label="Amount"
                  className="font-bold tabular-nums text-ink-950"
                >
                  {formatMoney(booking.price_minor, booking.currency)}
                </Td>
                <Td label="Actions" align="right">
                  {["CONFIRMED", "PENDING_PAYMENT"].includes(booking.status) ? (
                    <div>
                      <div className="inline-flex flex-wrap justify-end gap-2">
                        {booking.status === "CONFIRMED" &&
                        canCompleteAt(booking, now) ? (
                          <Button
                            size="sm"
                            onClick={() =>
                              complete.mutate(booking.id, {
                                onSuccess: () => setActionError(null),
                                onError: (error) =>
                                  setActionError(
                                    errorMessage(
                                      error,
                                      "Could not complete booking",
                                    ),
                                  ),
                              })
                            }
                            loading={
                              complete.isPending &&
                              complete.variables === booking.id
                            }
                          >
                            Complete
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setCancelId(booking.id)}
                        >
                          Cancel
                        </Button>
                      </div>
                      {booking.status === "CONFIRMED" &&
                      !canCompleteAt(booking, now) ? (
                        <p className="mt-1.5 text-xs text-ink-600">
                          Complete after {formatDateTime(booking.ends_at)}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </Td>
              </tr>
            ))}
          </DataTable>
          <LoadMoreButton
            hasMore={Boolean(bookingsQuery.hasNextPage)}
            loading={bookingsQuery.isFetchingNextPage}
            onClick={() => bookingsQuery.fetchNextPage()}
            label="Load more bookings"
          />
        </>
      )}

      <CancelBookingDialog
        bookingId={cancelId}
        open={Boolean(cancelId)}
        title="Cancel and refund this booking?"
        description="The customer is refunded in full and any vendor transfer is reversed."
        confirmLabel="Yes, cancel & refund"
        onClose={() => setCancelId(null)}
        onCancelled={() => setActionError(null)}
      />
    </Card>
  );
}
