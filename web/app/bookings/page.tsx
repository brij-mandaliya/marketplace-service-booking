"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { DateBlock } from "@/components/bookings/DateBlock";
import { Protected } from "@/components/Protected";
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  FilterRow,
  ListSkeleton,
  LoadMoreButton,
  PageHeading,
  RefreshButton,
  StatusBadge,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney, formatTime } from "@/lib/format";
import { useBookings } from "@/lib/queries/bookings";
import type { Booking } from "@/lib/types";

const FILTERS = [
  { value: "", label: "All" },
  { value: "PENDING_PAYMENT", label: "Awaiting payment" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "COMPLETED", label: "Completed" },
  { value: "REFUNDED", label: "Refunded" },
  { value: "CANCELLED_BY_CUSTOMER", label: "Cancelled" },
];

function BookingsList() {
  const { user } = useAuth();
  const [status, setStatus] = useState("");

  const {
    data,
    isLoading,
    error,
    refetch,
    isFetching,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useBookings(status);

  const bookings = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data],
  );

  const isVendor = user?.role === "VENDOR";

  return (
    <>
      <PageHeading
        title={isVendor ? "Vendor bookings" : "My bookings"}
        description={
          isVendor
            ? "Every customer who has booked your services."
            : "Track payments, upcoming visits and refunds."
        }
        action={
          <RefreshButton
            onClick={() => refetch()}
            refreshing={isFetching && !isFetchingNextPage}
          />
        }
      />

      <div className="mb-6 mt-8">
        <FilterRow
          label="Filter by status"
          options={FILTERS}
          value={status}
          onChange={setStatus}
        />
      </div>

      {isLoading ? (
        <div className="panel px-5 sm:px-6">
          <ListSkeleton rows={5} label="Loading bookings…" />
        </div>
      ) : error ? (
        <EmptyState
          title="Could not load bookings"
          description={errorMessage(error, "Please try again.")}
          action={<Button onClick={() => refetch()}>Retry</Button>}
        />
      ) : bookings.length === 0 ? (
        status ? (
          <EmptyState
            title="Nothing with this status"
            description="Other bookings may still be in your full list."
            action={
              <Button variant="outline" onClick={() => setStatus("")}>
                Show all bookings
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No bookings yet"
            description={
              isVendor
                ? "Once a customer books one of your services it will appear here."
                : "Find a service you love and book your first slot."
            }
            action={<ButtonLink href="/services">Browse services</ButtonLink>}
          />
        )
      ) : (
        <>
          <ul className="panel divide-y divide-ink-200 overflow-hidden">
            {bookings.map((booking) => (
              <li key={booking.id}>
                <BookingRow booking={booking} />
              </li>
            ))}
          </ul>
          <LoadMoreButton
            hasMore={Boolean(hasNextPage)}
            loading={isFetchingNextPage}
            onClick={() => fetchNextPage()}
            label="Load more bookings"
          />
        </>
      )}
    </>
  );
}

function BookingRow({ booking }: { booking: Booking }) {
  const unpaid = booking.status === "PENDING_PAYMENT";
  const upcoming = unpaid || booking.status === "CONFIRMED";
  // A 50% refund still ends in REFUNDED; the payment knows it was partial.
  const status =
    booking.payment_status === "PARTIALLY_REFUNDED"
      ? booking.payment_status
      : booking.status;
  const paymentFailed = unpaid && booking.payment_status === "FAILED";
  return (
    <Link
      href={`/bookings/${booking.id}`}
      className="flex items-center gap-4 p-4 transition-colors hover:bg-brand-50 focus-visible:-outline-offset-2 sm:gap-6 sm:px-6 sm:py-5"
    >
      <DateBlock value={booking.starts_at} muted={!upcoming} />
      <div className="min-w-0 flex-1">
        <p className="font-bold leading-snug text-ink-950 [overflow-wrap:anywhere]">
          {booking.service_title ?? "Service booking"}
        </p>
        <p className="mt-0.5 text-sm text-ink-600">
          {formatTime(booking.starts_at)}, {booking.vendor_display_name ?? "Vendor"}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StatusBadge status={status} />
          {paymentFailed ? <Badge tone="bad">Payment failed</Badge> : null}
        </div>
      </div>
      <div className="shrink-0 self-start text-right sm:self-center">
        <p className="font-bold tabular-nums text-ink-950">
          {formatMoney(booking.price_minor, booking.currency)}
        </p>
        <p className="mt-0.5 text-xs tabular-nums text-ink-500">
          Ref {booking.id.slice(0, 8)}
        </p>
      </div>
    </Link>
  );
}

export default function BookingsPage() {
  return (
    <Protected>
      <BookingsList />
    </Protected>
  );
}
