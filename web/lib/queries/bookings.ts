import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "@/lib/api";
import { queryKeys } from "@/lib/queries/keys";
import type {
  Booking,
  BookingListResponse,
  CompleteResponse,
} from "@/lib/types";

export const BOOKINGS_PAGE_SIZE = 20;

export function useBookings(status = "", pageSize = BOOKINGS_PAGE_SIZE) {
  return useInfiniteQuery({
    queryKey: queryKeys.bookings.list(status),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(pageSize) });
      if (status) params.set("status", status);
      if (pageParam) params.set("cursor", pageParam);
      return api<BookingListResponse>(`/bookings?${params}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
  });
}

export function useBooking(
  id: string,
  options: { pollWhilePending?: boolean } = {},
) {
  return useQuery({
    queryKey: queryKeys.bookings.detail(id),
    queryFn: () => api<Booking>(`/bookings/${id}`),
    refetchInterval: options.pollWhilePending
      ? (query) =>
          query.state.data?.status === "PENDING_PAYMENT" ? 5000 : false
      : undefined,
  });
}

function useInvalidateBookingData() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.bookings.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.vendor.earnings() });
    queryClient.invalidateQueries({ queryKey: queryKeys.vendor.transfers() });
  };
}

export function useCreateBooking() {
  const invalidate = useInvalidateBookingData();
  return useMutation({
    mutationFn: (input: { service_id: string; starts_at: string }) =>
      api<Booking>("/bookings", { method: "POST", body: input }),
    onSuccess: invalidate,
  });
}

export function useCancelBooking() {
  const invalidate = useInvalidateBookingData();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      api<Booking>(`/bookings/${id}/cancel`, {
        method: "POST",
        body: { reason: reason?.trim() ?? "" },
      }),
    onSuccess: invalidate,
  });
}

export function useCompleteBooking() {
  const invalidate = useInvalidateBookingData();
  return useMutation({
    mutationFn: (id: string) =>
      api<CompleteResponse>(`/bookings/${id}/complete`, { method: "POST" }),
    onSuccess: invalidate,
  });
}

export function useCheckout() {
  return useMutation({
    mutationFn: (id: string) =>
      api<{ checkout_url: string }>(`/bookings/${id}/checkout`, {
        method: "POST",
      }),
  });
}

export function useMockPay() {
  const invalidate = useInvalidateBookingData();
  return useMutation({
    mutationFn: (id: string) =>
      api<Booking>(`/bookings/${id}/mock-pay`, { method: "POST" }),
    onSuccess: invalidate,
  });
}

/** The API rejects completion before `ends_at` (409). */
export function canCompleteAt(booking: Pick<Booking, "ends_at">, now = Date.now()): boolean {
  const end = new Date(booking.ends_at).getTime();
  return Number.isFinite(end) && now >= end;
}
