// Query-key factory. Hierarchical keys allow broad invalidation, e.g.
// `queryKeys.bookings.all` invalidates every list and detail.

export interface ServiceFilters {
  q?: string;
  category?: string;
}

export const queryKeys = {
  services: {
    all: ["services"] as const,
    list: (filters: ServiceFilters) =>
      ["services", "list", filters] as const,
    detail: (id: string) => ["services", "detail", id] as const,
    mine: () => ["services", "mine"] as const,
  },
  slots: (serviceId: string) => ["slots", serviceId] as const,
  publicVendor: (vendorId: string | undefined) =>
    ["public-vendor", vendorId] as const,
  bookings: {
    all: ["bookings"] as const,
    list: (status: string) => ["bookings", "list", { status }] as const,
    detail: (id: string) => ["bookings", "detail", id] as const,
  },
  vendor: {
    all: ["vendor"] as const,
    me: () => ["vendor", "me"] as const,
    earnings: () => ["vendor", "earnings"] as const,
    transfers: () => ["vendor", "transfers"] as const,
    availability: () => ["vendor", "availability"] as const,
  },
  admin: {
    all: ["admin"] as const,
    commission: () => ["admin", "commission"] as const,
    vendors: () => ["admin", "vendors"] as const,
    payments: (limit: number) => ["admin", "payments", { limit }] as const,
    refunds: (limit: number) => ["admin", "refunds", { limit }] as const,
    webhooks: (limit: number) => ["admin", "webhooks", { limit }] as const,
    webhooksAll: () => ["admin", "webhooks"] as const,
    audit: (limit: number) => ["admin", "audit", { limit }] as const,
  },
};
