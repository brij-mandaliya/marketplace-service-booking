import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageShell } from "@/components/PageShell";
import { ServiceDetailClient } from "@/components/services/ServiceDetailClient";
import { formatMoney } from "@/lib/format";
import { serverFetch } from "@/lib/server-api";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function loadService(id: string) {
  if (!UUID_RE.test(id)) return Promise.resolve({ ok: false as const, status: 404 });
  return serverFetch<Service>(`/services/${id}`);
}

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const result = await loadService(params.id);
  if (!result.ok) {
    return { title: "Service" };
  }
  const service = result.data;
  const description =
    service.description?.slice(0, 160) ||
    `${service.category} · ${service.duration_minutes} min · ${formatMoney(service.price_minor, service.currency)}`;
  return {
    title: service.title,
    description,
    alternates: { canonical: `/services/${service.id}` },
    openGraph: { title: service.title, description, type: "website" },
    robots: service.is_active ? undefined : { index: false },
  };
}

export default async function ServicePage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { slot?: string | string[] };
}) {
  const result = await loadService(params.id);
  // A definite 404 renders the not-found page; any other failure (API down,
  // timeout) falls back to client-side fetching with its own error state.
  if (!result.ok && result.status === 404) notFound();
  const { slot } = searchParams;
  return (
    <PageShell>
      <ServiceDetailClient
        id={params.id}
        initialService={result.ok ? result.data : null}
        initialSlot={typeof slot === "string" ? slot : null}
      />
    </PageShell>
  );
}
