import type { Metadata } from "next";

import { CatalogClient } from "@/components/catalog/CatalogClient";
import { SERVICE_CATEGORIES } from "@/lib/categories";
import { CATALOG_PAGE_SIZE } from "@/lib/queries/constants";
import { serverFetch } from "@/lib/server-api";
import type { ServiceListResponse } from "@/lib/types";

// Server-render the first page of the catalog for crawlers and fast first
// paint; the client island takes over for search, filters and pagination.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Browse services",
  description:
    "Search home cleaning, personal training, tutoring, wellness and more from admin-approved vendors, and see their open times.",
  alternates: { canonical: "/services" },
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const q = first(searchParams.q)?.trim().slice(0, 100) || undefined;
  const requested = first(searchParams.category);
  const category = SERVICE_CATEGORIES.find((name) => name === requested);

  const params = new URLSearchParams({ limit: String(CATALOG_PAGE_SIZE) });
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  const result = await serverFetch<ServiceListResponse>(`/services?${params}`);

  return (
    <CatalogClient
      initialPage={result.ok ? result.data : null}
      initialQuery={q}
      initialCategory={category}
    />
  );
}
