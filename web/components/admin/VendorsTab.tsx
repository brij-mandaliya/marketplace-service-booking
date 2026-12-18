"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import type { AdminFeedback } from "@/components/admin/types";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Input,
  ListSkeleton,
  LoadMoreButton,
  RefreshButton,
  SectionHeading,
  Td,
  statusLabel,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { bpsToPercent, formatDate } from "@/lib/format";
import {
  useAdminVendors,
  useApproveVendor,
  useCommission,
  useSuspendVendor,
  useUpdateVendorCommission,
} from "@/lib/queries/admin";
import { queryKeys } from "@/lib/queries/keys";
import type { VendorAdmin } from "@/lib/types";

const COLUMNS = [
  { label: "Vendor" },
  { label: "Status" },
  { label: "Commission (bps)" },
  { label: "Joined" },
  { label: "Actions", align: "right" },
] as const;

export function VendorsTab({ onSuccess, onError }: AdminFeedback) {
  const queryClient = useQueryClient();
  const vendorsQuery = useAdminVendors(true);
  const commissionQuery = useCommission();
  const approve = useApproveVendor();
  const suspend = useSuspendVendor();
  const updateCommission = useUpdateVendorCommission();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [suspending, setSuspending] = useState<VendorAdmin | null>(null);

  const vendors = useMemo(
    () => vendorsQuery.data?.pages.flat() ?? [],
    [vendorsQuery.data],
  );

  return (
    <Card>
      <SectionHeading
        title="Vendors"
        description="Approve new vendors and override commission per account."
        action={
          <RefreshButton
            refreshing={vendorsQuery.isFetching && !vendorsQuery.isLoading}
            onClick={() =>
              queryClient.invalidateQueries({
                queryKey: queryKeys.admin.vendors(),
              })
            }
          />
        }
      />
      {vendorsQuery.isLoading ? (
        <ListSkeleton label="Loading vendors…" />
      ) : vendorsQuery.error ? (
        <Alert tone="error">
          Could not load vendors. {errorMessage(vendorsQuery.error, "")}
        </Alert>
      ) : vendors.length === 0 ? (
        <EmptyState title="No vendors registered" />
      ) : (
        <>
          <DataTable columns={COLUMNS}>
            {vendors.map((vendor) => {
              const draft =
                drafts[vendor.user_id] ??
                (vendor.commission_bps === null
                  ? ""
                  : String(vendor.commission_bps));
              const inputId = `commission-${vendor.user_id}`;
              return (
                <tr key={vendor.user_id}>
                  <Td label="Vendor">
                    <p className="text-base font-bold text-ink-950">
                      {vendor.display_name}
                    </p>
                    <p className="break-words text-ink-600">
                      {vendor.email}
                    </p>
                  </Td>
                  <Td label="Status">
                    <div className="flex flex-wrap justify-end gap-1.5 md:flex-col md:items-start">
                      <Badge tone={vendor.approved_by_admin ? "good" : "wait"}>
                        {vendor.approved_by_admin
                          ? "Approved"
                          : "Awaiting approval"}
                      </Badge>
                      <Badge tone={vendor.payouts_enabled ? "good" : "wait"}>
                        {vendor.payouts_enabled
                          ? "Payouts on"
                          : `Payouts off (${statusLabel(vendor.onboarding_status).toLowerCase()})`}
                      </Badge>
                      {vendor.account_status !== "ACTIVE" ? (
                        <Badge tone="bad">
                          Account {statusLabel(vendor.account_status).toLowerCase()}
                        </Badge>
                      ) : null}
                    </div>
                  </Td>
                  <Td label="Commission (bps)">
                    <div>
                      <div className="flex items-center justify-end gap-2 md:justify-start">
                        <label htmlFor={inputId} className="sr-only">
                          Commission for {vendor.display_name} (bps)
                        </label>
                        <Input
                          id={inputId}
                          type="number"
                          min={0}
                          max={10000}
                          step={25}
                          value={draft}
                          placeholder="Default"
                          onChange={(event) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [vendor.user_id]: event.target.value,
                            }))
                          }
                          className="h-9 w-24 tabular-nums"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Save commission for ${vendor.display_name}`}
                          onClick={() => {
                            const value = Number(draft);
                            if (
                              draft === "" ||
                              !Number.isInteger(value) ||
                              value < 0 ||
                              value > 10000
                            ) {
                              onError(
                                new Error(
                                  "Enter a commission between 0 and 10000 bps.",
                                ),
                              );
                              return;
                            }
                            updateCommission.mutate(
                              { vendorId: vendor.user_id, bps: value },
                              {
                                onSuccess: () =>
                                  onSuccess("Vendor commission updated."),
                                onError,
                              },
                            );
                          }}
                          loading={
                            updateCommission.isPending &&
                            updateCommission.variables?.vendorId ===
                              vendor.user_id
                          }
                        >
                          Save
                        </Button>
                      </div>
                      <p className="mt-1.5 text-xs text-ink-600">
                        {vendor.commission_bps === null
                          ? `Platform default, ${
                              commissionQuery.data
                                ? bpsToPercent(
                                    commissionQuery.data.commission_bps,
                                  )
                                : "…"
                            }`
                          : `Custom rate, ${bpsToPercent(vendor.commission_bps)}`}
                      </p>
                    </div>
                  </Td>
                  <Td label="Joined" className="whitespace-nowrap text-ink-600">
                    {formatDate(vendor.created_at)}
                  </Td>
                  <Td label="Actions" align="right">
                    <div className="inline-flex flex-wrap justify-end gap-2">
                      {!vendor.approved_by_admin ? (
                        <Button
                          size="sm"
                          onClick={() =>
                            approve.mutate(vendor.user_id, {
                              onSuccess: () => onSuccess("Vendor approved."),
                              onError,
                            })
                          }
                          loading={
                            approve.isPending &&
                            approve.variables === vendor.user_id
                          }
                        >
                          Approve
                        </Button>
                      ) : null}
                      {vendor.account_status !== "SUSPENDED" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSuspending(vendor)}
                        >
                          Suspend
                        </Button>
                      ) : null}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </DataTable>
          <LoadMoreButton
            hasMore={Boolean(vendorsQuery.hasNextPage)}
            loading={vendorsQuery.isFetchingNextPage}
            onClick={() => vendorsQuery.fetchNextPage()}
            label="Load more vendors"
          />
        </>
      )}

      <ConfirmDialog
        open={Boolean(suspending)}
        title={suspending ? `Suspend ${suspending.display_name}?` : "Suspend vendor?"}
        description="Their services will be deactivated and they can no longer accept bookings."
        confirmLabel="Suspend vendor"
        cancelLabel="Cancel"
        loading={suspend.isPending}
        error={suspend.error ? errorMessage(suspend.error, "Could not suspend vendor") : null}
        onCancel={() => {
          suspend.reset();
          setSuspending(null);
        }}
        onConfirm={() => {
          if (!suspending) return;
          suspend.mutate(suspending.user_id, {
            onSuccess: () => {
              setSuspending(null);
              onSuccess("Vendor suspended.");
            },
          });
        }}
      />
    </Card>
  );
}
