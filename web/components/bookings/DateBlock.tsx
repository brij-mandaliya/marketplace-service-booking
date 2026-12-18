import { cn } from "@/components/ui";

function part(date: Date, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", options).format(date);
}

/** Calendar-leaf date in the viewer's timezone; muted once it is over. */
export function DateBlock({
  value,
  muted = false,
  large = false,
}: {
  value: string;
  muted?: boolean;
  large?: boolean;
}) {
  const date = new Date(value);
  return (
    <time
      dateTime={value}
      className={cn(
        "flex shrink-0 flex-col overflow-hidden rounded-control text-center leading-none",
        large ? "w-[76px]" : "w-14 sm:w-16",
        muted ? "bg-ink-100 text-ink-600" : "bg-saffron-100 text-ink-950",
      )}
    >
      <span
        className={cn(
          "py-1.5 text-xs font-semibold",
          muted ? "bg-ink-200" : "bg-saffron-400",
        )}
      >
        {part(date, { month: "short" })}
      </span>
      <span
        className={cn(
          "pt-2 font-bold tabular-nums",
          large ? "text-[2rem]" : "text-2xl",
        )}
      >
        {part(date, { day: "numeric" })}
      </span>
      <span className="pb-2 pt-1 text-xs">
        {part(date, { weekday: "short" })}
      </span>
    </time>
  );
}
