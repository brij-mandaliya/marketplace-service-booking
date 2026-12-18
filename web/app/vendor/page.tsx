"use client";

import { Protected } from "@/components/Protected";
import { Alert, PageLoader } from "@/components/ui";
import { AvailabilityEditor } from "@/components/vendor/AvailabilityEditor";
import { IncomingBookings } from "@/components/vendor/IncomingBookings";
import { ServicesPanel } from "@/components/vendor/ServicesPanel";
import { TransfersTable } from "@/components/vendor/TransfersTable";
import {
  EarningsStats,
  PayoutSetup,
  VendorHeader,
} from "@/components/vendor/VendorHeader";
import { errorMessage } from "@/lib/api";
import { useVendorEarnings, useVendorMe } from "@/lib/queries/vendor";

function VendorStudio() {
  const meQuery = useVendorMe();
  const earningsQuery = useVendorEarnings();

  if (meQuery.isLoading) return <PageLoader label="Loading vendor studio…" />;

  if (meQuery.error || !meQuery.data) {
    return (
      <Alert tone="error" title="Vendor profile unavailable">
        {errorMessage(meQuery.error, "Try refreshing the page.")}
      </Alert>
    );
  }

  const me = meQuery.data;

  return (
    <div className="space-y-6">
      <VendorHeader me={me} />
      <PayoutSetup me={me} />
      <EarningsStats />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_440px]">
        <div className="min-w-0 space-y-6">
          <IncomingBookings />
          <ServicesPanel canPublish={me.can_publish} />
          <TransfersTable currency={earningsQuery.data?.currency} />
        </div>
        <AvailabilityEditor />
      </div>
    </div>
  );
}

export default function VendorPage() {
  return (
    <Protected role="VENDOR">
      <VendorStudio />
    </Protected>
  );
}
