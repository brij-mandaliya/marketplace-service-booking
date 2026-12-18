"use client";

import { useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ListSkeleton,
  SectionHeading,
} from "@/components/ui";
import { Icon } from "@/components/icons";
import { ServiceForm } from "@/components/vendor/ServiceForm";
import { errorMessage } from "@/lib/api";
import { formatDuration, formatMoney } from "@/lib/format";
import { useDeactivateService, useMyServices } from "@/lib/queries/services";
import type { Service } from "@/lib/types";

export function ServicesPanel({ canPublish }: { canPublish: boolean }) {
  const servicesQuery = useMyServices();
  const deactivate = useDeactivateService();
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Service | null>(null);

  return (
    <Card>
      <SectionHeading
        title="Your services"
        description="Active services appear in the public catalog immediately."
        action={
          <Button
            size="sm"
            variant={adding ? "ghost" : "primary"}
            aria-expanded={adding}
            aria-controls="service-form"
            onClick={() => setAdding((open) => !open)}
          >
            <Icon name={adding ? "close" : "plus"} className="h-4 w-4" />
            {adding ? "Close form" : "Add a service"}
          </Button>
        }
      />

      <div id="service-form">
        {adding ? (
          <ServiceForm canPublish={canPublish} onCreated={() => setAdding(false)} />
        ) : null}
      </div>

      {servicesQuery.isLoading ? (
        <ListSkeleton label="Loading services…" />
      ) : servicesQuery.error ? (
        <Alert tone="error">
          Could not load your services.{" "}
          {errorMessage(servicesQuery.error, "")}
        </Alert>
      ) : !servicesQuery.data || servicesQuery.data.length === 0 ? (
        <EmptyState
          title="No services yet"
          description="Add your first service so customers can find you."
        />
      ) : (
        <ul className="divide-y divide-ink-100">
          {servicesQuery.data.map((service) => (
            <li
              key={service.id}
              className="flex flex-wrap items-center justify-between gap-3 py-4"
            >
              <div className="min-w-0">
                <p className="font-bold text-ink-950 [overflow-wrap:anywhere]">
                  {service.title}
                </p>
                <p className="mt-0.5 text-sm tabular-nums text-ink-600">
                  {service.category}, {formatDuration(service.duration_minutes)},{" "}
                  {formatMoney(service.price_minor, service.currency)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={service.is_active ? "good" : "closed"}>
                  {service.is_active ? "Active" : "Inactive"}
                </Badge>
                {service.is_active ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPending(service)}
                    aria-label={`Deactivate ${service.title}`}
                  >
                    Deactivate
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title="Deactivate this service?"
        description={
          pending
            ? `“${pending.title}” will be removed from the catalog. Existing bookings are not affected.`
            : undefined
        }
        confirmLabel="Deactivate"
        cancelLabel="Keep active"
        loading={deactivate.isPending}
        error={
          deactivate.error
            ? errorMessage(deactivate.error, "Could not deactivate service")
            : null
        }
        onCancel={() => {
          deactivate.reset();
          setPending(null);
        }}
        onConfirm={() => {
          if (!pending) return;
          deactivate.mutate(pending.id, {
            onSuccess: () => setPending(null),
          });
        }}
      />
    </Card>
  );
}
