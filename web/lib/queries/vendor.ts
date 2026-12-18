import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { queryKeys } from "@/lib/queries/keys";
import type {
  AvailabilityRule,
  EarningsSummary,
  Transfer,
  VendorMe,
} from "@/lib/types";

export function useVendorMe() {
  return useQuery({
    queryKey: queryKeys.vendor.me(),
    queryFn: () => api<VendorMe>("/vendors/me"),
  });
}

export function useVendorEarnings() {
  return useQuery({
    queryKey: queryKeys.vendor.earnings(),
    queryFn: () => api<EarningsSummary>("/vendors/me/earnings"),
  });
}

export function useVendorTransfers(limit: number) {
  return useQuery({
    queryKey: [...queryKeys.vendor.transfers(), { limit }],
    queryFn: () => api<Transfer[]>(`/vendors/me/transfers?limit=${limit}`),
    placeholderData: (previous) => previous,
  });
}

export function useAvailability() {
  return useQuery({
    queryKey: queryKeys.vendor.availability(),
    queryFn: () => api<AvailabilityRule[]>("/vendors/me/availability"),
  });
}

export interface AvailabilityRuleInput {
  weekday: number;
  start_time: string;
  end_time: string;
  timezone: string;
}

export function useSaveAvailability() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rules: AvailabilityRuleInput[]) =>
      api<AvailabilityRule[]>("/vendors/me/availability", {
        method: "PUT",
        body: { rules },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.vendor.availability(),
      });
      queryClient.invalidateQueries({ queryKey: ["slots"] });
    },
  });
}

export function useOnboardingLink() {
  return useMutation({
    mutationFn: () =>
      api<{ url: string; account_id: string }>("/vendors/me/onboarding-link", {
        method: "POST",
      }),
  });
}

export function useMockOnboard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<VendorMe>("/vendors/me/mock-onboard", { method: "POST" }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.vendor.me() }),
  });
}
