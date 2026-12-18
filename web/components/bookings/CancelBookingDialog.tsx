"use client";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { errorMessage } from "@/lib/api";
import { useCancelBooking } from "@/lib/queries/bookings";

/** Confirm + optional reason for cancelling a booking (customer or vendor). */
export function CancelBookingDialog({
  bookingId,
  open,
  title = "Cancel this booking?",
  description,
  confirmLabel = "Yes, cancel booking",
  onClose,
  onCancelled,
}: {
  bookingId: string | null;
  open: boolean;
  title?: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  onClose: () => void;
  onCancelled?: () => void;
}) {
  const cancel = useCancelBooking();

  return (
    <ConfirmDialog
      open={open && Boolean(bookingId)}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      cancelLabel="Keep booking"
      reasonLabel="Reason (optional)"
      reasonPlaceholder="Let the other party know why"
      loading={cancel.isPending}
      error={cancel.error ? errorMessage(cancel.error, "Could not cancel booking") : null}
      onCancel={() => {
        cancel.reset();
        onClose();
      }}
      onConfirm={(reason) => {
        if (!bookingId) return;
        cancel.mutate(
          { id: bookingId, reason },
          {
            onSuccess: () => {
              cancel.reset();
              onClose();
              onCancelled?.();
            },
          },
        );
      }}
    />
  );
}
