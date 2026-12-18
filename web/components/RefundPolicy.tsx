import { cn } from "@/components/ui";

const DAY_MS = 24 * 60 * 60 * 1000;

const stages = [
  {
    id: "full",
    refund: "100% back",
    when: "More than 24 hours before",
    grow: "flex-[5]",
    bar: "bg-brand-700",
  },
  {
    id: "half",
    refund: "50% back",
    when: "Within 24 hours",
    grow: "flex-[4]",
    bar: "bg-brand-300",
  },
  {
    id: "none",
    refund: "No refund",
    when: "After the start time",
    grow: "flex-[3]",
    bar: "bg-ink-200",
  },
] as const;

/** Mirrors app/modules/ledger/policy.py; the API makes the final decision. */
function stageAt(startsAt: string, now: number): (typeof stages)[number]["id"] {
  const left = new Date(startsAt).getTime() - now;
  if (left <= 0) return "none";
  return left > DAY_MS ? "full" : "half";
}

/**
 * The cancellation policy drawn along the run-up to an appointment. With
 * `startsAt` and `now`, the stage that applies today is marked.
 */
export function RefundPolicy({
  startsAt,
  now,
}: {
  startsAt?: string;
  now?: number;
}) {
  const current = startsAt && now ? stageAt(startsAt, now) : null;
  return (
    <div>
      <ol className="flex gap-1">
        {stages.map((stage) => {
          const active = stage.id === current;
          return (
            <li
              key={stage.id}
              aria-current={active ? "step" : undefined}
              className={cn("min-w-0", stage.grow)}
            >
              <div className={cn("h-3 rounded-[4px]", stage.bar)} />
              <p className="mt-2.5 text-sm font-bold text-ink-950">
                {stage.refund}
              </p>
              <p className="text-xs text-ink-600">{stage.when}</p>
              {active ? (
                <p className="mt-1.5 inline-block rounded bg-saffron-300 px-1.5 text-xs font-semibold text-saffron-900">
                  Now
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-sm text-ink-600">
        If the vendor cancels, you always get a full refund.
      </p>
    </div>
  );
}
