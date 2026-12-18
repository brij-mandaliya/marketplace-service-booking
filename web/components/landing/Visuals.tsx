import { Icon } from "@/components/icons";
import { HoldTicker } from "@/components/landing/HoldTicker";
import { RefundPolicy } from "@/components/RefundPolicy";
import { cn, StatusBadge } from "@/components/ui";

/*
 * Illustrations of real screens, drawn with the app's own styles. They are
 * decorative: the text beside each one says the same thing.
 */

function Frame({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "select-none rounded-panel border border-ink-200 bg-white p-5 shadow-raised sm:p-6",
        className,
      )}
    >
      {children}
    </div>
  );
}

const DAYS = [
  ["Mon", "21"],
  ["Tue", "22"],
  ["Wed", "23"],
  ["Thu", "24"],
  ["Fri", "25"],
] as const;
const TIMES = ["9:00 am", "9:30 am", "10:00 am", "11:30 am", "12:00 pm", "2:30 pm"];

export function SlotVisual() {
  return (
    <Frame>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-bold text-ink-950">Choose a slot</p>
        <p className="text-xs text-ink-500">Times in your time zone</p>
      </div>
      <div className="mt-4 grid grid-cols-5 gap-1.5">
        {DAYS.map(([day, date], index) => (
          <div
            key={day}
            className={cn(
              "rounded-control py-2 text-center",
              index === 1 ? "bg-brand-800 text-white" : "bg-ink-50 text-ink-700",
            )}
          >
            <span className="block text-xs">{day}</span>
            <span className="block text-base font-bold">{date}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-3">
        {TIMES.map((time) => (
          <div
            key={time}
            className={cn(
              "rounded-control border py-2.5 text-center text-sm font-semibold tabular-nums",
              time === "10:00 am"
                ? "border-saffron-400 bg-saffron-400 text-brand-950"
                : "border-ink-200 text-ink-800",
            )}
          >
            {time}
          </div>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-4">
        <p className="text-sm text-ink-600">
          <span className="font-semibold text-ink-900">Tue 22</span>, 10:00 –
          11:00 am
        </p>
        <span className="rounded-control bg-brand-700 px-4 py-2 text-sm font-semibold text-white">
          Book this slot
        </span>
      </div>
    </Frame>
  );
}

export function HoldVisual() {
  return (
    <Frame>
      <div className="grid grid-cols-3 gap-1">
        {[
          ["Slot reserved", "bg-brand-700", "text-ink-900"],
          ["Payment", "bg-saffron-400", "text-ink-900"],
          ["Appointment", "bg-ink-200", "text-ink-500"],
        ].map(([label, bar, text]) => (
          <div key={label}>
            <span className={cn("block h-1.5 rounded-full", bar)} />
            <span className={cn("mt-2 block text-xs font-semibold sm:text-sm", text)}>
              {label}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-ink-600">To pay</p>
      <p className="text-heading font-bold text-ink-950">₹450.50</p>
      <div className="mt-4 rounded-control bg-saffron-100 px-4 py-3 text-saffron-900">
        <p className="font-bold">
          <HoldTicker /> left to pay
        </p>
        <p className="text-sm">The time is yours until the hold runs out.</p>
      </div>
      <div className="mt-4 rounded-control bg-brand-700 py-3 text-center font-semibold text-white">
        Pay now
      </div>
    </Frame>
  );
}

export function RefundVisual() {
  return (
    <Frame>
      <p className="font-bold text-ink-950">Cancellation policy</p>
      <p className="mb-6 mt-1 text-sm text-ink-600">
        Worked out from the time left before the start.
      </p>
      <RefundPolicy />
    </Frame>
  );
}

export function PayoutVisual() {
  return (
    <Frame>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-ink-600">Completed booking</p>
          <p className="text-heading font-bold text-ink-950">₹1,499.00</p>
        </div>
        <StatusBadge status="COMPLETED" />
      </div>
      <div className="mt-5 flex h-3 gap-1">
        <span className="flex-[85] rounded-full bg-brand-700" />
        <span className="flex-[15] rounded-full bg-brand-300" />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-ink-600">Vendor’s share</dt>
          <dd className="text-title font-bold text-ink-950">₹1,274.15</dd>
        </div>
        <div>
          <dt className="text-ink-600">Commission (15%)</dt>
          <dd className="text-title font-bold text-ink-950">₹224.85</dd>
        </div>
      </dl>
      <ol className="mt-5 space-y-2 border-t border-ink-100 pt-4 text-sm">
        {["Marked complete", "Transfer created", "Paid out to the vendor"].map(
          (step) => (
            <li key={step} className="flex items-center gap-2 text-ink-800">
              <Icon name="check" className="h-4 w-4 text-brand-600" />
              {step}
            </li>
          ),
        )}
      </ol>
    </Frame>
  );
}

/** The small "held for you" card that floats over the hero's day board. */
export function HeldCard({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex select-none items-center gap-3 rounded-panel bg-white py-3 pl-3 pr-5 text-ink-900 shadow-overlay",
        className,
      )}
    >
      <span className="grid h-11 w-11 place-items-center rounded-control bg-saffron-400 text-brand-950">
        <Icon name="clock" className="h-6 w-6" />
      </span>
      <span>
        <span className="block text-xs text-ink-600">Held for you</span>
        <span className="block text-title font-bold">
          <HoldTicker /> left to pay
        </span>
      </span>
    </div>
  );
}
