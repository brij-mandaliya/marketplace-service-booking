import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/config";
import { serverFetch } from "@/lib/server-api";
import type { ServiceListResponse } from "@/lib/types";

// Rendered per request so the service list is current and the build does not
// depend on the API being reachable.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/services`, changeFrequency: "daily", priority: 0.9 },
  ];
  const result = await serverFetch<ServiceListResponse>("/services?limit=100");
  if (result.ok) {
    for (const service of result.data.items) {
      entries.push({
        url: `${SITE_URL}/services/${service.id}`,
        lastModified: service.created_at,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }
  }
  return entries;
}
