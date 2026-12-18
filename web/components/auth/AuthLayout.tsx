import type { ReactNode } from "react";

import { cn } from "@/components/ui";

// Hours of a working week; true marks the slots drawn as taken.
const WEEK = [
  [0, 1, 1, 0, 0, 1],
  [1, 1, 0, 0, 1, 0],
  [0, 0, 1, 1, 0, 0],
  [1, 0, 0, 1, 1, 1],
  [0, 1, 0, 0, 1, 0],
];

/** Two-column frame for log in and register. */
export function AuthLayout({
  heading,
  intro,
  aside,
  children,
}: {
  heading: string;
  intro: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid max-w-5xl overflow-hidden rounded-[20px] border border-ink-200 bg-white lg:grid-cols-2">
      <div className="hidden flex-col justify-between gap-12 bg-brand-900 p-10 text-white lg:flex">
        <div>
          <p className="text-heading font-bold">{heading}</p>
          <p className="mt-4 text-brand-100">{intro}</p>
          {aside}
        </div>
        <div aria-hidden="true" className="grid grid-cols-5 gap-2">
          {WEEK.map((day, index) => (
            <div key={index} className="grid gap-2">
              {day.map((taken, hour) => (
                <span
                  key={hour}
                  className={cn(
                    "h-5 rounded-[4px]",
                    index === 2 && hour === 3
                      ? "bg-saffron-400"
                      : taken
                        ? "bg-brand-700"
                        : "bg-brand-800",
                  )}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="p-6 sm:p-10">{children}</div>
    </div>
  );
}
