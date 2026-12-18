import { Icon } from "@/components/icons";
import { cn } from "@/components/ui";
import type { Booking } from "@/lib/types";

type State = "done" | "current" | "todo" | "stopped";

const PAID = ["SUCCEEDED", "REFUNDED", "PARTIALLY_REFUNDED"];

function stepsFor(booking: Booking): { label: string; state: State }[] {
  const reserved = { label: "Slot reserved", state: "done" as const };
  const paid = PAID.includes(booking.payment_status ?? "");
  switch (booking.status) {
    case "PENDING_PAYMENT":
      return [
        reserved,
        { label: "Payment", state: "current" },
        { label: "Appointment", state: "todo" },
      ];
    case "CONFIRMED":
      return [
        reserved,
        { label: "Paid", state: "done" },
        { label: "Appointment", state: "current" },
      ];
    case "COMPLETED":
      return [
        reserved,
        { label: "Paid", state: "done" },
        { label: "Completed", state: "done" },
      ];
    case "EXPIRED":
      return [reserved, { label: "Hold ran out", state: "stopped" }];
    default:
      return [
        reserved,
        ...(paid ? [{ label: "Paid", state: "done" as const }] : []),
        { label: "Cancelled", state: "stopped" },
        ...(booking.status === "REFUNDED"
          ? [{ label: "Refunded", state: "done" as const }]
          : []),
      ];
  }
}

const bars: Record<State, string> = {
  done: "bg-brand-700",
  current: "bg-saffron-400",
  todo: "bg-ink-200",
  stopped: "bg-red-600",
};

/** Where a booking is in its life, from reserved to completed or refunded. */
export function BookingProgress({ booking }: { booking: Booking }) {
  return (
    <ol className="flex gap-1">
      {stepsFor(booking).map((step) => (
        <li
          key={step.label}
          aria-current={step.state === "current" ? "step" : undefined}
          className="min-w-0 flex-1"
        >
          <div className={cn("h-2 rounded-[3px]", bars[step.state])} />
          <p
            className={cn(
              "mt-2 flex items-center gap-1 text-sm",
              step.state === "todo"
                ? "text-ink-500"
                : "font-semibold text-ink-900",
            )}
          >
            {step.state === "done" ? (
              <Icon name="check" className="h-4 w-4 text-brand-700 max-sm:hidden" />
            ) : null}
            {step.label}
          </p>
        </li>
      ))}
    </ol>
  );
}
