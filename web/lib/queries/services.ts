import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";

import { api } from "@/lib/api";
import { CATALOG_PAGE_SIZE } from "@/lib/queries/constants";
import { queryKeys, type ServiceFilters } from "@/lib/queries/keys";
import type {
  Service,
  ServiceListResponse,
  SlotsResponse,
  VendorPublic,
} from "@/lib/types";

export { CATALOG_PAGE_SIZE };

export function serviceListPath(
  filters: ServiceFilters,
  cursor?: string | null,
  limit = CATALOG_PAGE_SIZE,
): string {
  const params = new URLSearchParams({ limit: String(limit) });
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.category) params.set("category", filters.category);
  if (cursor) params.set("cursor", cursor);
  return `/services?${params.toString()}`;
}

export function useServiceCatalog(
  filters: ServiceFilters,
  initialPage?: ServiceListResponse | null,
  /** The filters `initialPage` was fetched with; defaults to no filters. */
  initialFilters: ServiceFilters = {},
) {
  const isDefault =
    (filters.q?.trim() || undefined) === (initialFilters.q?.trim() || undefined) &&
    filters.category === initialFilters.category;
  return useInfiniteQuery({
    queryKey: queryKeys.services.list(filters),
    queryFn: ({ pageParam }) =>
      api<ServiceListResponse>(serviceListPath(filters, pageParam), {
        auth: false,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
    initialData:
      isDefault && initialPage
        ? ({
            pages: [initialPage],
            pageParams: [null],
          } satisfies InfiniteData<ServiceListResponse, string | null>)
        : undefined,
  });
}

export function useService(id: string, initialData?: Service | null) {
  return useQuery({
    queryKey: queryKeys.services.detail(id),
    queryFn: () => api<Service>(`/services/${id}`, { auth: false }),
    initialData: initialData ?? undefined,
  });
}

export function usePublicVendor(vendorId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.publicVendor(vendorId),
    queryFn: () => api<VendorPublic>(`/vendors/${vendorId}`, { auth: false }),
    enabled: Boolean(vendorId),
  });
}

export const SLOT_LEAD_MINUTES = 30;
export const SLOT_WINDOW_DAYS = 14;

/** Slot window computed at fetch time, so every refetch moves with "now". */
export function slotRange(now: number = Date.now()): { from: string; to: string } {
  return {
    from: new Date(now + SLOT_LEAD_MINUTES * 60 * 1000).toISOString(),
    to: new Date(now + SLOT_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString(),
  };
}

function slotsQueryOptions(serviceId: string, vendorId: string | undefined) {
  return {
    queryKey: queryKeys.slots(serviceId),
    queryFn: () => {
      const range = slotRange();
      const params = new URLSearchParams({
        service_id: serviceId,
        from: range.from,
        to: range.to,
      });
      return api<SlotsResponse>(`/vendors/${vendorId}/slots?${params}`, {
        auth: false,
      });
    },
    enabled: Boolean(vendorId),
    refetchOnWindowFocus: true,
  };
}

export function useSlots(serviceId: string, vendorId: string | undefined) {
  return useQuery({
    ...slotsQueryOptions(serviceId, vendorId),
    refetchInterval: 60_000,
  });
}

/** Slots for several services at once; shares its cache with `useSlots`. */
export function useSlotsFor(services: readonly Service[]) {
  return useQueries({
    queries: services.map((service) =>
      slotsQueryOptions(service.id, service.vendor_id),
    ),
  });
}

// ---------------------------------------------------------------------------
// Vendor-owned services
// ---------------------------------------------------------------------------

export interface ServiceInput {
  title: string;
  category: string;
  duration_minutes: number;
  price_minor: number;
  description: string;
  currency: string;
}

export function useMyServices() {
  return useQuery({
    queryKey: queryKeys.services.mine(),
    queryFn: () => api<Service[]>("/services/mine"),
  });
}

export function useCreateService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ServiceInput) =>
      api<Service>("/services", { method: "POST", body: input }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.services.all }),
  });
}

export function useDeactivateService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (serviceId: string) =>
      api<void>(`/services/${serviceId}`, { method: "DELETE" }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.services.all }),
  });
}
