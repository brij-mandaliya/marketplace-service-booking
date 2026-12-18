"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { BookingProgress } from "@/components/bookings/BookingProgress";
import { CancelBookingDialog } from "@/components/bookings/CancelBookingDialog";
import { DateBlock } from "@/components/bookings/DateBlock";
import { HoldCountdown } from "@/components/bookings/HoldCountdown";
import { Protected } from "@/components/Protected";
import { RefundPolicy } from "@/components/RefundPolicy";
import {
  Alert,
  BackLink,
  Button,
  ButtonLink,
  Card,
  PageLoader,
  Ref,
  StatusBadge,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { TEST_MODE } from "@/lib/config";
import { formatDateTime, formatMoney, formatTime } from "@/lib/format";
import {
  canCompleteAt,
  useBooking,
  useCheckout,
  useCompleteBooking,
  useMockPay,
} from "@/lib/queries/bookings";
import { navigateTo, resolveCheckoutUrl } from "@/lib/redirect";
import { useNow } from "@/lib/use-now";

function BookingDetail() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const now = useNow();
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  const bookingQuery = useBooking(id, { pollWhilePending: true });
  const checkoutMutation = useCheckout();
  const mockPayMutation = useMockPay();
  const completeMutation = useCompleteBooking();

  const onActionError = (error: unknown) => {
    setActionError(errorMessage(error, "Something went wrong"));
  };

  if (bookingQuery.isLoading) return <PageLoader label="Loading booking…" />;

  if (bookingQuery.error || !bookingQuery.data) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Alert tone="error" title="Booking not found">
          {errorMessage(
            bookingQuery.error,
            "This booking does not exist or you do not have access.",
          )}
        </Alert>
        <ButtonLink href="/bookings" variant="outline">
          Back to bookings
        </ButtonLink>
      </div>
    );
  }

  const booking = bookingQuery.data;
  const isCustomer = user?.id === booking.customer_id;
  const isVendor = user?.role === "VENDOR" && user.id === booking.vendor_id;
  const awaitingPayment = booking.status === "PENDING_PAYMENT";
  const paidSuccessRedirect = searchParams.get("status") === "success";
  const completable = canCompleteAt(booking, now);

  const cancelCopy = isVendor
    ? {
        title: "Cancel and refund this booking?",
        description:
          "The customer is refunded in full and any vendor transfer is reversed.",
        confirm: "Yes, cancel & refund",
      }
    : awaitingPayment
      ? {
          title: "Cancel this unpaid booking?",
          description: "The held slot is released immediately.",
          confirm: "Yes, cancel booking",
        }
      : {
          title: "Cancel this booking?",
          description:
            "Refund is 100% more than 24h before start, otherwise 50%. No refund after the start time.",
          confirm: "Yes, cancel booking",
        };

  const closed = ["COMPLETED", "EXPIRED", "REFUNDED"].includes(booking.status);
  const cancellable =
    (isCustomer && (awaitingPayment || booking.status === "CONFIRMED")) ||
    (isVendor && booking.status === "CONFIRMED");

  return (
    <>
      <BackLink href="/bookings">All bookings</BackLink>

      <div className="mt-4 space-y-3 empty:hidden">
        {paidSuccessRedirect && awaitingPayment ? (
          <Alert tone="info" title="Confirming your payment">
            Stripe has sent you back. We are waiting for the webhook to confirm
            the booking. This page refreshes automatically.
          </Alert>
        ) : null}

        {actionError ? (
          <Alert tone="error" title="Action failed">
            {actionError}
          </Alert>
        ) : null}
      </div>

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="sm:p-8">
          <div className="flex items-start gap-5">
            <DateBlock value={booking.starts_at} muted={closed} large />
            <div className="min-w-0">
              <StatusBadge status={booking.status} />
              <h1 className="mt-2 text-heading font-bold text-ink-950">
                {booking.service_title ?? "Service booking"}
              </h1>
              <p className="mt-1 text-ink-600">
                with {booking.vendor_display_name ?? "vendor"}
              </p>
            </div>
          </div>

          <div className="mt-8">
            <BookingProgress booking={booking} />
          </div>

          <dl className="mt-8 grid gap-x-8 gap-y-5 border-t border-ink-200 pt-6 text-sm sm:grid-cols-2">
            <Fact label="Starts">{formatDateTime(booking.starts_at)}</Fact>
            <Fact label="Ends">{formatDateTime(booking.ends_at)}</Fact>
            <Fact label="Booked on">{formatDateTime(booking.created_at)}</Fact>
            <Fact label="Reference">
              <Ref id={booking.id} />
            </Fact>
          </dl>
        </Card>

        <Card>
          <h2 className="text-sm font-medium text-ink-600">
            {awaitingPayment ? "To pay" : "Price"}
          </h2>
          <p className="mt-1 text-heading font-bold tabular-nums text-ink-950">
            {formatMoney(booking.price_minor, booking.currency)}
          </p>
          <p className="mt-2 flex items-center gap-2 text-sm text-ink-600">
            <span>Payment</span>
            {booking.payment_status && booking.payment_status !== "CREATED" ? (
              <StatusBadge status={booking.payment_status} />
            ) : (
              <span>not made yet</span>
            )}
          </p>

          {awaitingPayment && booking.expires_at ? (
            <p className="mt-4 rounded-xl bg-saffron-100 px-4 py-3 text-sm text-saffron-900">
              <span className="block font-bold">
                <HoldCountdown expiresAt={booking.expires_at} />
              </span>
              The slot is held until {formatTime(booking.expires_at)}.
            </p>
          ) : null}

          <div className="mt-5 space-y-2 empty:hidden">
            {isCustomer && awaitingPayment ? (
              <>
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() =>
                    checkoutMutation.mutate(id, {
                      onSuccess: (result) => {
                        const target = resolveCheckoutUrl(
                          result.checkout_url,
                          window.location.origin,
                          TEST_MODE,
                        );
                        if (!navigateTo(target, router)) {
                          setActionError(
                            "The payment provider returned an unexpected checkout link. Please try again or contact support.",
                          );
                        }
                      },
                      onError: onActionError,
                    })
                  }
                  loading={checkoutMutation.isPending}
                >
                  Pay now
                </Button>
                {TEST_MODE ? (
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() =>
                      mockPayMutation.mutate(id, {
                        onSuccess: () => setActionError(null),
                        onError: onActionError,
                      })
                    }
                    loading={mockPayMutation.isPending}
                  >
                    Simulate payment (test)
                  </Button>
                ) : null}
              </>
            ) : null}

            {isVendor && booking.status === "CONFIRMED" ? (
              completable ? (
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() =>
                    completeMutation.mutate(id, {
                      onSuccess: () => setActionError(null),
                      onError: onActionError,
                    })
                  }
                  loading={completeMutation.isPending}
                >
                  Mark as completed
                </Button>
              ) : (
                <p className="text-sm text-ink-600">
                  You can mark this completed after{" "}
                  {formatDateTime(booking.ends_at)}.
                </p>
              )
            ) : null}

            {cancellable ? (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => setCancelOpen(true)}
              >
                {isVendor ? "Cancel & refund" : "Cancel booking"}
              </Button>
            ) : null}

            {awaitingPayment && isVendor ? (
              <p className="text-sm text-ink-600">
                Waiting for the customer to complete payment.
              </p>
            ) : null}

            {closed ? (
              <p className="text-sm text-ink-600">
                This booking is closed. No further actions are available.
              </p>
            ) : null}
          </div>
        </Card>

        <Card className="sm:p-8">
          <h2 className="mb-5 text-title font-bold text-ink-950">
            Cancellation policy
          </h2>
          <RefundPolicy
            startsAt={
              booking.status === "CONFIRMED" ? booking.starts_at : undefined
            }
            now={now}
          />
        </Card>
      </div>

      <CancelBookingDialog
        bookingId={booking.id}
        open={cancelOpen}
        title={cancelCopy.title}
        description={cancelCopy.description}
        confirmLabel={cancelCopy.confirm}
        onClose={() => setCancelOpen(false)}
        onCancelled={() => setActionError(null)}
      />
    </>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-ink-600">{label}</dt>
      <dd className="mt-0.5 font-semibold text-ink-950">{children}</dd>
    </div>
  );
}

export default function BookingDetailPage() {
  return (
    <Protected>
      <Suspense fallback={<PageLoader label="Loading booking…" />}>
        <BookingDetail />
      </Suspense>
    </Protected>
  );
}
