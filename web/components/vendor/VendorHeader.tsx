"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  PageHeading,
  statusLabel,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { STRIPE_CONNECT_ORIGIN, TEST_MODE } from "@/lib/config";
import { bpsToPercent, formatDate, formatMoney } from "@/lib/format";
import {
  useMockOnboard,
  useOnboardingLink,
  useVendorEarnings,
} from "@/lib/queries/vendor";
import { navigateTo, resolveRedirect } from "@/lib/redirect";
import type { VendorMe } from "@/lib/types";

export function VendorHeader({ me }: { me: VendorMe }) {
  return (
    <PageHeading
      title={me.display_name}
      action={
        <>
          <ButtonLink href="/services" variant="outline" size="sm">
            View marketplace
          </ButtonLink>
          <ButtonLink href="/bookings" variant="outline" size="sm">
            All bookings
          </ButtonLink>
        </>
      }
    >
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-600">
        <Badge tone={me.approved_by_admin ? "good" : "wait"}>
          {me.approved_by_admin ? "Approved" : "Awaiting approval"}
        </Badge>
        <Badge tone={me.payouts_enabled ? "good" : "wait"}>
          {me.payouts_enabled ? "Payouts on" : "Payouts not set up"}
        </Badge>
        {me.commission_bps !== null ? (
          <span>Commission {bpsToPercent(me.commission_bps)}</span>
        ) : null}
        <span>Member since {formatDate(me.created_at)}</span>
      </div>
    </PageHeading>
  );
}

export function PayoutSetup({ me }: { me: VendorMe }) {
  const router = useRouter();
  const onboard = useOnboardingLink();
  const mockOnboard = useMockOnboard();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-4 empty:hidden">
      {!me.approved_by_admin ? (
        <Alert tone="warning" title="Waiting for admin approval">
          An administrator reviews every vendor before services go live. You can
          set your weekly hours in the meantime.
        </Alert>
      ) : null}

      {!me.payouts_enabled ? (
        <Card className="border-brand-200 bg-brand-50">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-title font-bold text-ink-950">
                Finish payout setup
              </h2>
              <p className="mt-1 max-w-xl text-ink-700">
                Connect a Stripe Express account so the marketplace can transfer
                your share automatically when a booking is completed.
              </p>
              <p className="mt-2 text-sm text-ink-600">
                Current onboarding status:{" "}
                <span className="font-semibold">
                  {statusLabel(me.onboarding_status)}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {me.approved_by_admin ? (
                <>
                  <Button
                    onClick={() =>
                      onboard.mutate(undefined, {
                        onSuccess: (result) => {
                          const target = resolveRedirect(result.url, {
                            origin: window.location.origin,
                            allowedOrigins: [STRIPE_CONNECT_ORIGIN],
                            internalPathPrefixes: TEST_MODE
                              ? ["/vendor/onboarding/"]
                              : undefined,
                          });
                          if (!navigateTo(target, router)) {
                            setError(
                              "Received an unexpected onboarding link. Please try again.",
                            );
                          }
                        },
                        onError: (err) =>
                          setError(errorMessage(err, "Could not start onboarding")),
                      })
                    }
                    loading={onboard.isPending}
                  >
                    Continue with Stripe
                  </Button>
                  {TEST_MODE ? (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        mockOnboard.mutate(undefined, {
                          onSuccess: () => setError(null),
                          onError: (err) =>
                            setError(errorMessage(err, "Mock onboarding failed")),
                        })
                      }
                      loading={mockOnboard.isPending}
                    >
                      Complete mock onboarding
                    </Button>
                  ) : null}
                </>
              ) : (
                <p className="max-w-xs text-sm font-medium text-saffron-700">
                  Payout setup unlocks after an administrator approves your
                  vendor account.
                </p>
              )}
            </div>
          </div>
          {error ? (
            <div className="mt-3">
              <Alert tone="error" title="Action failed">
                {error}
              </Alert>
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

export function EarningsStats() {
  const { data: earnings, isLoading, error, refetch } = useVendorEarnings();

  if (isLoading) {
    return (
      <div role="status" className="rounded-panel bg-brand-900 p-6 sm:p-8">
        <span className="sr-only">Loading earnings…</span>
        <div className="h-[104px] animate-pulse rounded-lg bg-brand-800" />
      </div>
    );
  }

  if (error || !earnings) {
    return (
      <Alert
        tone="error"
        title="Could not load earnings"
        action={
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        }
      >
        {errorMessage(error, "Please try again.")}
      </Alert>
    );
  }

  const { currency } = earnings;
  const total = earnings.paid_minor + earnings.pending_minor;
  const paidShare = total > 0 ? (earnings.paid_minor / total) * 100 : 0;

  return (
    <section
      aria-label="Earnings"
      className="grid gap-8 rounded-panel bg-brand-900 p-6 text-white sm:p-8 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-14"
    >
      <div>
        <p className="text-sm text-brand-200">Total earned</p>
        <p className="mt-1 text-heading font-bold tabular-nums">
          {formatMoney(earnings.total_earned_minor, currency)}
        </p>
        <p className="mt-1 text-sm text-brand-200">
          Net of platform commission
        </p>
      </div>
      <div>
        <div
          aria-hidden="true"
          className="flex h-4 overflow-hidden rounded-[5px] bg-brand-800"
        >
          <span className="bg-brand-300" style={{ width: `${paidShare}%` }} />
          <span
            className="bg-saffron-400"
            style={{ width: total > 0 ? `${100 - paidShare}%` : 0 }}
          />
        </div>
        <dl className="mt-3 flex flex-wrap justify-between gap-x-8 gap-y-3 text-sm">
          <div>
            <dt className="flex items-center gap-2 text-brand-200">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-brand-300" />
              Paid out
            </dt>
            <dd className="mt-0.5 text-title font-bold tabular-nums">
              {formatMoney(earnings.paid_minor, currency)}
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-2 text-brand-200">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-saffron-400" />
              Transfers still processing
            </dt>
            <dd className="mt-0.5 text-title font-bold tabular-nums">
              {formatMoney(earnings.pending_minor, currency)}
            </dd>
          </div>
        </dl>
      </div>
      <div className="lg:border-l lg:border-brand-700 lg:pl-14">
        <p className="text-sm text-brand-200">Completed bookings</p>
        <p className="mt-1 text-heading font-bold tabular-nums">
          {earnings.completed_bookings}
        </p>
      </div>
    </section>
  );
}
