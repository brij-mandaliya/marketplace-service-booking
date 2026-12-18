import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "@/lib/api";
import { queryKeys } from "@/lib/queries/keys";
import type {
  AuditLog,
  MessageResponse,
  PaymentAdmin,
  RefundAdmin,
  VendorAdmin,
  WebhookAdmin,
} from "@/lib/types";

/** Admin list endpoints accept `limit` up to 200 (audit log: 500). */
export const ADMIN_PAGE_SIZE = 50;
export const ADMIN_MAX_LIMIT = 200;
export const AUDIT_MAX_LIMIT = 500;

export function useCommission() {
  return useQuery({
    queryKey: queryKeys.admin.commission(),
    queryFn: () => api<{ commission_bps: number }>("/admin/commission"),
  });
}

export function useAdminVendors(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: queryKeys.admin.vendors(),
    queryFn: ({ pageParam }) =>
      api<VendorAdmin[]>(
        `/admin/vendors?limit=${ADMIN_PAGE_SIZE}&offset=${pageParam}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (lastPage, _pages, lastOffset) =>
      lastPage.length === ADMIN_PAGE_SIZE
        ? lastOffset + ADMIN_PAGE_SIZE
        : undefined,
    enabled,
  });
}

function limitedList<T>(
  key: readonly unknown[],
  path: string,
  limit: number,
  enabled: boolean,
) {
  return {
    queryKey: key,
    queryFn: () => api<T[]>(`${path}?limit=${limit}`),
    enabled,
    placeholderData: (previous: T[] | undefined) => previous,
  };
}

export function useAdminPayments(limit: number, enabled: boolean) {
  return useQuery(
    limitedList<PaymentAdmin>(
      queryKeys.admin.payments(limit),
      "/admin/payments",
      limit,
      enabled,
    ),
  );
}

export function useAdminRefunds(limit: number, enabled: boolean) {
  return useQuery(
    limitedList<RefundAdmin>(
      queryKeys.admin.refunds(limit),
      "/admin/refunds",
      limit,
      enabled,
    ),
  );
}

export function useAdminWebhooks(limit: number, enabled: boolean) {
  return useQuery(
    limitedList<WebhookAdmin>(
      queryKeys.admin.webhooks(limit),
      "/admin/webhooks",
      limit,
      enabled,
    ),
  );
}

export function useAuditLog(limit: number, enabled: boolean) {
  return useQuery(
    limitedList<AuditLog>(
      queryKeys.admin.audit(limit),
      "/admin/audit-logs",
      limit,
      enabled,
    ),
  );
}

export function useApproveVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vendorId: string) =>
      api<VendorAdmin>(`/admin/vendors/${vendorId}/approve`, {
        method: "POST",
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.vendors() }),
  });
}

export function useSuspendVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vendorId: string) =>
      api<MessageResponse>(`/admin/vendors/${vendorId}/suspend`, {
        method: "POST",
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.vendors() }),
  });
}

export function useUpdateVendorCommission() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ vendorId, bps }: { vendorId: string; bps: number }) =>
      api<MessageResponse>(`/admin/vendors/${vendorId}/commission`, {
        method: "PUT",
        body: { commission_bps: bps },
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.vendors() }),
  });
}

export function useUpdateGlobalCommission() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bps: number) =>
      api<{ commission_bps: number }>("/admin/commission", {
        method: "PUT",
        body: { commission_bps: bps },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.commission() });
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.vendors() });
    },
  });
}

export function useRetryWebhook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (eventId: string) =>
      api<MessageResponse>(`/admin/webhooks/${eventId}/retry`, {
        method: "POST",
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.admin.webhooksAll(),
      }),
  });
}
