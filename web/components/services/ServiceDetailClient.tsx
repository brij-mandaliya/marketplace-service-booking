"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CategoryArt } from "@/components/catalog/CategoryArt";
import { RefundPolicy } from "@/components/RefundPolicy";
import { SlotPicker } from "@/components/services/SlotPicker";
import {
  Alert,
  BackLink,
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  PageLoader,
  Spinner,
} from "@/components/ui";
import { ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { TEST_MODE } from "@/lib/config";
import {
  currentTimeZone,
  formatClock,
  formatDate,
  formatDateTime,
  formatDuration,
  formatMoney,
  timeZoneAbbreviation,
} from "@/lib/format";
import { useCreateBooking } from "@/lib/queries/bookings";
import {
  SLOT_WINDOW_DAYS,
  usePublicVendor,
  useService,
  useSlots,
} from "@/lib/queries/services";
import { navigateTo, resolveCheckoutUrl } from "@/lib/redirect";
import type { Service } from "@/lib/types";

export function ServiceDetailClient({
  id,
  initialService,
  initialSlot = null,
}: {
  id: string;
  initialService?: Service | null;
  /** Start time carried in the URL (day board, or back from login). */
  initialSlot?: string | null;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const [selected, setSelected] = useState<string | null>(initialSlot);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<{ message: string; showBookings: boolean } | null>(null);
  // Resolved after mount so server and client render the same markup.
  const [timeZone, setTimeZone] = useState<string | undefined>(undefined);

  useEffect(() => {
    setTimeZone(currentTimeZone());
  }, []);

  const serviceQuery = useService(id, initialService);
  const vendorQuery = usePublicVendor(serviceQuery.data?.vendor_id);
  const slotsQuery = useSlots(id, serviceQuery.data?.vendor_id);

  useEffect(() => {
    if (!selected || !slotsQuery.data) return;
    const exists = slotsQuery.data.slots.some((slot) => slot.start === selected);
    if (exists) return;
    setSelected(null);
    // Keep a more specific booking error if one is already showing.
    setError(
      (previous) =>
        previous ?? {
          message: "That time is no longer open. Please choose another.",
          showBookings: false,
        },
    );
  }, [slotsQuery.data, selected]);

  const bookMutation = useCreateBooking();

  const handleBook = () => {
    setError(null);
    if (!selected) {
      setError({ message: "Choose a time slot first.", showBookings: false });
      return;
    }
    if (!user) {
      const back = `/services/${id}?slot=${encodeURIComponent(selected)}`;
      router.push(`/login?next=${encodeURIComponent(back)}`);
      return;
    }
    if (user.role !== "CUSTOMER") {
      setError({
        message: "Only customer accounts can book services.",
        showBookings: false,
      });
      return;
    }
    bookMutation.mutate(
      { service_id: id, starts_at: selected },
      {
        onSuccess: (booking) => {
          if (booking.checkout_url) {
            const target = resolveCheckoutUrl(
              booking.checkout_url,
              window.location.origin,
              TEST_MODE,
            );
            if (navigateTo(target, router)) return;
          }
          router.push(`/bookings/${booking.id}`);
        },
        onError: (mutationError) => {
          // 409 (slot taken / too many unpaid bookings) and 429 (rate limit)
          // carry a useful RFC 7807 `detail`; show it as-is.
          const status =
            mutationError instanceof ApiError ? mutationError.status : 0;
          setError({
            message: errorMessage(mutationError, "Could not create booking"),
            showBookings: status === 409 || status === 429,
          });
          slotsQuery.refetch();
        },
      },
    );
  };

  if (serviceQuery.isLoading) return <PageLoader label="Loading service…" />;
  if (serviceQuery.error || !serviceQuery.data) {
    return (
      <EmptyState
        title="Service not found"
        description="It may have been deactivated by the vendor."
        action={
          <ButtonLink href="/services" variant="outline">
            Back to catalog
          </ButtonLink>
        }
      />
    );
  }

  const service = serviceQuery.data;
  const vendor = vendorQuery.data;
  const vendorName = vendor?.display_name ?? service.vendor_display_name;
  const serviceCount = vendor?.service_count ?? 1;
  const price = formatMoney(service.price_minor, service.currency);
  const selectedSlot = slotsQuery.data?.slots.find(
    (slot) => slot.start === selected,
  );
  const bookLabel = user ? "Book this slot" : "Log in to book";

  return (
    <>
      <BackLink href="/services">Back to catalog</BackLink>

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-10 pb-20 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-14 lg:pb-0">
        <div className="min-w-0">
          <CategoryArt
            category={service.category}
            className="h-52 rounded-panel py-6 sm:h-72 sm:py-8"
          />

          <p className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-600">
            {service.category}
            <span aria-hidden="true" className="text-ink-300">
              /
            </span>
            {formatDuration(service.duration_minutes)}
            {!service.is_active ? (
              <Badge tone="closed">Not bookable</Badge>
            ) : null}
          </p>
          <h1 className="mt-2 text-heading font-bold text-ink-950">
            {service.title}
          </h1>
          <p className="mt-5 max-w-prose whitespace-pre-line text-ink-700">
            {service.description || "No description provided."}
          </p>

          <section className="mt-10 border-t border-ink-200 pt-8">
            <h2 className="text-title font-bold text-ink-950">
              About {vendorName ?? "the vendor"}
            </h2>
            {vendor ? (
              <>
                <p className="mt-2 max-w-prose text-ink-700">
                  {vendor.bio || "This vendor has not added a bio yet."}
                </p>
                <p className="mt-3 text-sm text-ink-600">
                  Member since {formatDate(vendor.member_since)}, with{" "}
                  {serviceCount} active service{serviceCount === 1 ? "" : "s"}
                </p>
              </>
            ) : null}
          </section>

          <section className="mt-10 border-t border-ink-200 pt-8">
            <h2 className="mb-5 text-title font-bold text-ink-950">
              Cancellation and refunds
            </h2>
            <RefundPolicy
              startsAt={selectedSlot?.start}
              now={selectedSlot ? Date.now() : undefined}
            />
          </section>
        </div>

        <div ref={pickerRef} className="min-w-0 scroll-mt-20">
          <div className="panel p-5 shadow-raised sm:p-6 lg:sticky lg:top-24">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-title font-bold text-ink-950">
                Choose a slot
              </h2>
              {slotsQuery.isFetching && !slotsQuery.isLoading ? (
                <Spinner className="h-4 w-4 text-brand-700" />
              ) : null}
            </div>
            <p className="mb-4 mt-0.5 text-sm text-ink-600">
              Next {SLOT_WINDOW_DAYS} days
              {timeZone
                ? `, times in ${timeZoneAbbreviation(timeZone)} (${timeZone})`
                : ""}
            </p>

            {error ? (
              <div className="mb-4">
                <Alert
                  tone="error"
                  action={
                    error.showBookings ? (
                      <ButtonLink href="/bookings" size="sm" variant="outline">
                        View my bookings
                      </ButtonLink>
                    ) : undefined
                  }
                >
                  {error.message}
                </Alert>
              </div>
            ) : null}

            <SlotPicker
              slots={slotsQuery.data?.slots}
              loading={slotsQuery.isLoading || vendorQuery.isLoading}
              error={slotsQuery.error}
              onRetry={() => slotsQuery.refetch()}
              selected={selected}
              onSelect={(start) => {
                setSelected(start);
                setError(null);
              }}
              timeZone={timeZone}
            />

            <div className="mt-5 border-t border-ink-200 pt-5">
              <div className="flex items-start justify-between gap-4">
                <p className="text-sm text-ink-600" aria-live="polite">
                  {selectedSlot ? (
                    <>
                      <span className="block font-semibold text-ink-950">
                        {formatDateTime(selectedSlot.start, timeZone)}
                      </span>
                      until {formatClock(selectedSlot.end, timeZone)}
                    </>
                  ) : (
                    "Select a time to continue."
                  )}
                </p>
                <p className="shrink-0 text-title font-bold tabular-nums text-ink-950">
                  {price}
                </p>
              </div>
              <Button
                size="lg"
                className="mt-4 w-full"
                onClick={handleBook}
                loading={bookMutation.isPending}
                disabled={!selected}
              >
                {bookLabel}
              </Button>
              <p className="mt-3 text-center text-xs text-ink-600">
                The slot is held for 15 minutes while you pay.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Thumb-reach summary; the picker itself sits far down on a phone. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-overlay lg:hidden">
        <div className="shell flex items-center justify-between gap-4 py-3">
          <p className="min-w-0 text-sm leading-tight">
            <span className="block text-base font-bold tabular-nums text-ink-950">
              {price}
            </span>
            <span className="block truncate text-ink-600">
              {selectedSlot
                ? formatDateTime(selectedSlot.start, timeZone)
                : formatDuration(service.duration_minutes)}
            </span>
          </p>
          {selectedSlot ? (
            <Button onClick={handleBook} loading={bookMutation.isPending}>
              {bookLabel}
            </Button>
          ) : (
            <Button
              onClick={() => pickerRef.current?.scrollIntoView()}
            >
              Choose a time
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
