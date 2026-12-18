"use client";

import { Icon } from "@/components/icons";
import { Protected } from "@/components/Protected";
import {
  Alert,
  ButtonLink,
  Card,
  ListSkeleton,
  statusLabel,
} from "@/components/ui";
import { TEST_MODE } from "@/lib/config";
import { useVendorMe } from "@/lib/queries/vendor";

function OnboardingDone() {
  const vendorQuery = useVendorMe();

  return (
    <Card className="mx-auto max-w-xl sm:p-10">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-saffron-400 text-brand-950">
        <Icon name="check" className="h-7 w-7" />
      </span>
      <h1 className="mt-6 text-heading font-bold text-ink-950">
        Onboarding complete
      </h1>
      <p className="mt-3 text-ink-700">
        {TEST_MODE
          ? "Mock mode is on, so payouts were enabled instantly. In production Stripe syncs the status through the account.updated webhook."
          : "Stripe will sync your final verification status through the account.updated webhook. You can publish services once payouts are enabled."}
      </p>

      <div className="mt-6">
        {vendorQuery.isLoading ? (
          <ListSkeleton rows={2} label="Checking status…" />
        ) : vendorQuery.data ? (
          <dl className="divide-y divide-ink-200 rounded-xl bg-ink-50 px-4 text-sm">
            {[
              ["Account", vendorQuery.data.stripe_account_id ?? "—"],
              ["Onboarding", statusLabel(vendorQuery.data.onboarding_status)],
              [
                "Payouts enabled",
                vendorQuery.data.payouts_enabled ? "Yes" : "Not yet",
              ],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-3">
                <dt className="shrink-0 text-ink-600">{label}</dt>
                <dd className="text-right font-semibold text-ink-950 [overflow-wrap:anywhere]">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <Alert tone="error">Could not load your vendor profile.</Alert>
        )}
      </div>

      <div className="mt-8 flex flex-wrap gap-2">
        <ButtonLink href="/vendor">Go to vendor studio</ButtonLink>
        <ButtonLink href="/services" variant="outline">
          Browse marketplace
        </ButtonLink>
      </div>
    </Card>
  );
}

export default function OnboardingDonePage() {
  return (
    <Protected role="VENDOR">
      <OnboardingDone />
    </Protected>
  );
}
