"use client";

import { useState } from "react";

import {
  Alert,
  Card,
  DataTable,
  EmptyState,
  ListSkeleton,
  LoadMoreButton,
  Ref,
  SectionHeading,
  Td,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { AUDIT_MAX_LIMIT, useAuditLog } from "@/lib/queries/admin";

const PAGE = 100;

const COLUMNS = [
  { label: "When" },
  { label: "Actor" },
  { label: "Action" },
  { label: "Entity" },
  { label: "Metadata" },
] as const;

export function AuditTab() {
  const [limit, setLimit] = useState(PAGE);
  const query = useAuditLog(limit, true);
  const rows = query.data ?? [];

  return (
    <Card>
      <SectionHeading
        title="Audit log"
        description="Append-only record of sensitive operations."
      />
      {query.isLoading ? (
        <ListSkeleton label="Loading audit log…" />
      ) : query.error ? (
        <Alert tone="error">
          Could not load the audit log. {errorMessage(query.error, "")}
        </Alert>
      ) : rows.length === 0 ? (
        <EmptyState title="No audit entries yet" />
      ) : (
        <>
          <DataTable columns={COLUMNS}>
            {rows.map((entry) => (
              <tr key={entry.id}>
                <Td label="When" className="whitespace-nowrap text-ink-600">
                  {formatDateTime(entry.created_at)}
                </Td>
                <Td label="Actor">
                  {entry.actor_id ? <Ref id={entry.actor_id} /> : "System"}
                </Td>
                <Td label="Action" className="font-semibold text-ink-950">
                  {entry.action}
                </Td>
                <Td label="Entity" className="text-ink-600">
                  <span>
                    {entry.entity} <Ref id={entry.entity_id} />
                  </span>
                </Td>
                <Td label="Metadata">
                  <code className="block min-w-0 max-w-[360px] rounded-md bg-ink-50 px-2 py-1 text-left font-sans text-xs text-ink-700 [overflow-wrap:anywhere]">
                    {JSON.stringify(entry.metadata)}
                  </code>
                </Td>
              </tr>
            ))}
          </DataTable>
          <LoadMoreButton
            hasMore={rows.length >= limit && limit < AUDIT_MAX_LIMIT}
            loading={query.isFetching}
            onClick={() =>
              setLimit((value) => Math.min(value + PAGE, AUDIT_MAX_LIMIT))
            }
            label="Load more entries"
          />
        </>
      )}
    </Card>
  );
}
