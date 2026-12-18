"use client";

import { useCallback, useState } from "react";

import { AuditTab } from "@/components/admin/AuditTab";
import { CommissionPanel } from "@/components/admin/CommissionPanel";
import { PaymentsTab } from "@/components/admin/PaymentsTab";
import { RefundsTab } from "@/components/admin/RefundsTab";
import { VendorsTab } from "@/components/admin/VendorsTab";
import { WebhooksTab } from "@/components/admin/WebhooksTab";
import { Protected } from "@/components/Protected";
import { TabList, TabPanel } from "@/components/Tabs";
import { Toast } from "@/components/Toast";
import { PageHeading } from "@/components/ui";
import { errorMessage } from "@/lib/api";

const TABS = [
  { id: "vendors", label: "Vendors" },
  { id: "payments", label: "Payments" },
  { id: "refunds", label: "Refunds" },
  { id: "webhooks", label: "Webhooks" },
  { id: "audit", label: "Audit log" },
] as const;

type Tab = (typeof TABS)[number]["id"];

const ID_PREFIX = "admin";

function AdminConsole() {
  const [tab, setTab] = useState<Tab>("vendors");
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const onSuccess = useCallback((message: string) => {
    setActionError(null);
    setActionMessage(message);
  }, []);
  const onError = useCallback((error: unknown) => {
    setActionMessage(null);
    setActionError(errorMessage(error, "The action failed"));
  }, []);
  const dismiss = useCallback(() => {
    setActionError(null);
    setActionMessage(null);
  }, []);
  const feedback = { onSuccess, onError };

  return (
    <div className="space-y-8">
      <PageHeading
        title="Admin console"
        description="Approve vendors, tune commissions, and inspect payments, refunds and webhooks."
      />

      <CommissionPanel {...feedback} />

      <TabList
        items={TABS}
        selected={tab}
        onSelect={setTab}
        label="Admin sections"
        idPrefix={ID_PREFIX}
      />

      <TabPanel idPrefix={ID_PREFIX} id={tab}>
        {tab === "vendors" ? <VendorsTab {...feedback} /> : null}
        {tab === "payments" ? <PaymentsTab /> : null}
        {tab === "refunds" ? <RefundsTab /> : null}
        {tab === "webhooks" ? <WebhooksTab {...feedback} /> : null}
        {tab === "audit" ? <AuditTab /> : null}
      </TabPanel>

      {actionError ? (
        <Toast tone="error" title="Action failed" onDismiss={dismiss}>
          {actionError}
        </Toast>
      ) : actionMessage ? (
        <Toast tone="success" onDismiss={dismiss}>
          {actionMessage}
        </Toast>
      ) : null}
    </div>
  );
}

export default function AdminPage() {
  return (
    <Protected role="ADMIN">
      <AdminConsole />
    </Protected>
  );
}
