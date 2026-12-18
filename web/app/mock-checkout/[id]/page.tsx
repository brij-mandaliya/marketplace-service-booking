"use client";

import { useParams, useRouter } from "next/navigation";

import { HoldCountdown } from "@/components/bookings/HoldCountdown";
import { Protected } from "@/components/Protected";
import {
  Alert,
  BackLink,
  Button,
  ButtonLink,
  Input,
  Label,
  PageLoader,
  statusLabel,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { useBooking, useMockPay } from "@/lib/queries/bookings";

function MockCheckout() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();

  const bookingQuery = useBooking(id);
  const payMutation = useMockPay();

  if (bookingQuery.isLoading) return <PageLoader label="Preparing checkout…" />;

  if (bookingQuery.error || !bookingQuery.data) {
    return (
      <Alert tone="error" title="Checkout unavailable">
        {errorMessage(bookingQuery.error, "We could not load this booking.")}
      </Alert>
    );
  }

  const booking = bookingQuery.data;

  if (booking.status !== "PENDING_PAYMENT") {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <Alert tone="info" title="There is nothing to pay for this booking">
          Its status is {statusLabel(booking.status).toLowerCase()}.
        </Alert>
        <ButtonLink href={`/bookings/${booking.id}`}>View booking</ButtonLink>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <BackLink href={`/bookings/${booking.id}`}>
        Cancel and return to booking
      </BackLink>

      <div className="mt-5 grid overflow-hidden rounded-[20px] border border-ink-200 md:grid-cols-2">
        <div className="bg-brand-900 p-6 text-white sm:p-10">
          <h2 className="text-sm font-medium text-brand-200">Order summary</h2>
          <p className="mt-2 text-display font-bold tabular-nums">
            {formatMoney(booking.price_minor, booking.currency)}
          </p>
          <div className="mt-8 border-t border-brand-700 pt-6">
            <p className="text-title font-bold">
              {booking.service_title ?? "Service booking"}
            </p>
            <p className="mt-1 text-brand-100">{booking.vendor_display_name}</p>
            <p className="mt-4 text-brand-100">
              {formatDateTime(booking.starts_at)}
            </p>
            <p className="text-sm text-brand-200">
              Booking ref {booking.id.slice(0, 8)}
            </p>
          </div>
          {booking.expires_at ? (
            <p className="mt-6 inline-block rounded-lg bg-saffron-400 px-3 py-1 text-sm font-bold text-brand-950">
              <HoldCountdown expiresAt={booking.expires_at} />
            </p>
          ) : null}
        </div>

        <div className="bg-white p-6 sm:p-10">
          <h1 className="text-heading font-bold text-ink-950">Mock checkout</h1>
          <p className="mt-2 text-sm text-ink-600">
            This is a simulated payment page. No card is charged.
          </p>

          <div className="mt-8 space-y-5">
            <div>
              <Label htmlFor="card">Card number</Label>
              <Input
                id="card"
                defaultValue="4242 4242 4242 4242"
                readOnly
                inputMode="numeric"
                className="tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="expiry">Expiry</Label>
                <Input id="expiry" defaultValue="12 / 34" readOnly />
              </div>
              <div>
                <Label htmlFor="cvc">CVC</Label>
                <Input id="cvc" defaultValue="123" readOnly />
              </div>
            </div>
          </div>

          {payMutation.error ? (
            <div className="mt-5">
              <Alert tone="error">
                {errorMessage(payMutation.error, "Payment simulation failed")}
              </Alert>
            </div>
          ) : null}

          <Button
            size="lg"
            className="mt-6 w-full"
            onClick={() =>
              payMutation.mutate(id, {
                onSuccess: () => router.push(`/bookings/${id}`),
              })
            }
            loading={payMutation.isPending}
          >
            Pay {formatMoney(booking.price_minor, booking.currency)}
          </Button>
          <p className="mt-4 text-xs text-ink-600">
            In production this redirects to Stripe Checkout. The webhook
            confirms the booking asynchronously.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function MockCheckoutPage() {
  return (
    <Protected role="CUSTOMER">
      <MockCheckout />
    </Protected>
  );
}
