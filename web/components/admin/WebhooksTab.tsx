"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { AdminFeedback } from "@/components/admin/types";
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
import { formatDateTime } from "@/lib/format";
import {
  ADMIN_MAX_LIMIT,
  ADMIN_PAGE_SIZE,
  useAdminWebhooks,
  useRetryWebhook,
} from "@/lib/queries/admin";
import { queryKeys } from "@/lib/queries/keys";

const COLUMNS = [
  { label: "Event" },
  { label: "Type" },
  { label: "Status" },
  { label: "Attempts" },
  { label: "Received" },
  { label: "Actions", align: "right" },
] as const;

export function WebhooksTab({ onSuccess, onError }: AdminFeedback) {
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(ADMIN_PAGE_SIZE);
  const query = useAdminWebhooks(limit, true);
  const retry = useRetryWebhook();
  const rows = query.data ?? [];

  return (
    <Card>
      <SectionHeading
        title="Webhook events"
        description="Idempotent processing with retry for failed events."
        action={
          <RefreshButton
            refreshing={query.isFetching && !query.isLoading}
            onClick={() =>
              queryClient.invalidateQueries({
                queryKey: queryKeys.admin.webhooksAll(),
              })
            }
          />
        }
      />
      {query.isLoading ? (
        <ListSkeleton label="Loading webhooks…" />
      ) : query.error ? (
        <Alert tone="error">
          Could not load webhooks. {errorMessage(query.error, "")}
        </Alert>
      ) : rows.length === 0 ? (
        <EmptyState title="No webhook events yet" />
      ) : (
        <>
          <DataTable columns={COLUMNS}>
            {rows.map((event) => (
              <tr key={event.id}>
                <Td label="Event">
                  <p className="text-ink-950 [overflow-wrap:anywhere]">
                    {event.provider_event_id}
                  </p>
                  {event.last_error ? (
                    <p className="mt-1 max-w-[320px] text-xs text-red-700 [overflow-wrap:anywhere]">
                      {event.last_error}
                    </p>
                  ) : null}
                </Td>
                <Td
                  label="Type"
                  className="text-ink-600 [overflow-wrap:anywhere]"
                >
                  {event.event_type}
                </Td>
                <Td label="Status">
                  <StatusBadge status={event.status} />
                </Td>
                <Td label="Attempts" className="tabular-nums text-ink-600">
                  {event.attempts}
                </Td>
                <Td label="Received" className="text-ink-600">
                  {formatDateTime(event.received_at)}
                </Td>
                <Td label="Actions" align="right">
                  {["FAILED", "DEAD", "RECEIVED"].includes(event.status) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        retry.mutate(event.id, {
                          onSuccess: () => onSuccess("Webhook re-queued."),
                          onError,
                        })
                      }
                      loading={retry.isPending && retry.variables === event.id}
                    >
                      Retry
                    </Button>
                  ) : null}
                </Td>
              </tr>
            ))}
          </DataTable>
          <LoadMoreButton
            hasMore={rows.length >= limit && limit < ADMIN_MAX_LIMIT}
            loading={query.isFetching}
            onClick={() =>
              setLimit((value) => Math.min(value + ADMIN_PAGE_SIZE, ADMIN_MAX_LIMIT))
            }
            label="Load more events"
          />
        </>
      )}
    </Card>
  );
}
