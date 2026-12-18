import Link from "next/link";
import {
  forwardRef,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

import { Icon, type IconName } from "@/components/icons";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg
      className={cn("h-5 w-5 animate-spin text-current", className)}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z"
      />
    </svg>
  );
}

type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "inverse"
  | "inverseOutline"
  | "accent";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-800",
  secondary: "bg-brand-100 text-brand-800 hover:bg-brand-200",
  outline:
    "border border-ink-300 bg-white text-ink-800 hover:border-ink-400 hover:bg-ink-50",
  ghost: "text-ink-700 hover:bg-ink-100 hover:text-ink-900",
  danger: "bg-red-700 text-white hover:bg-red-800 focus-visible:outline-red-700",
  inverse:
    "bg-white text-brand-900 hover:bg-brand-100 focus-visible:outline-white",
  // For use on aubergine fields only.
  inverseOutline:
    "border border-white/35 text-white hover:border-white/60 hover:bg-white/10 focus-visible:outline-white",
  accent:
    "bg-saffron-400 text-brand-950 hover:bg-saffron-300 focus-visible:outline-saffron-400",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-11 px-4 text-sm",
  lg: "h-12 px-5 text-base",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn("btn-base", buttonVariants[variant], buttonSizes[size], className);
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses({ variant, size, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}

interface ButtonLinkProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/** A link styled as a button. Never nest <Button> inside <Link>. */
export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link
      href={href}
      className={buttonClasses({ variant, size, className })}
      {...props}
    >
      {children}
    </Link>
  );
}

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn("input-base", className)} {...props} />;
});
Input.displayName = "Input";

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn("input-base h-auto min-h-[104px] resize-y py-2.5", className)}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement>
>(function Select({ className, children, ...props }, ref) {
  return (
    <select ref={ref} className={cn("input-base", className)} {...props}>
      {children}
    </select>
  );
});
Select.displayName = "Select";

export function Label({
  children,
  htmlFor,
  className,
}: {
  children: ReactNode;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <label htmlFor={htmlFor} className={cn("label-base", className)}>
      {children}
    </label>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("panel p-5 sm:p-6", className)}>{children}</div>;
}

/** Page title block shared by every signed-in screen. */
export function PageHeading({
  title,
  description,
  action,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 max-sm:has-[[data-compact]]:flex-nowrap max-sm:has-[[data-compact]]:items-start">
      <div className="min-w-0">
        <h1 className="text-heading font-bold text-ink-950">{title}</h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-ink-600">{description}</p>
        ) : null}
        {children}
      </div>
      {action ? <div className="flex flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 basis-48">
        <h2 className="text-title font-bold text-ink-950">{title}</h2>
        {description ? (
          <p className="mt-1 text-sm text-ink-600">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function BackLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-1.5 py-1 text-sm font-medium text-ink-600 transition-colors hover:text-brand-700"
    >
      <Icon
        name="arrowLeft"
        className="h-4 w-4 transition-transform group-hover:-translate-x-0.5"
      />
      {children}
    </Link>
  );
}

export function RefreshButton({
  onClick,
  refreshing = false,
}: {
  onClick: () => void;
  refreshing?: boolean;
}) {
  return (
    <Button
      data-compact
      variant="ghost"
      size="sm"
      onClick={onClick}
      aria-busy={refreshing || undefined}
    >
      <Icon
        name="refresh"
        className={cn("h-4 w-4", refreshing && "animate-spin")}
      />
      <span className="max-sm:sr-only">Refresh</span>
    </Button>
  );
}

/** Single-choice filter row; scrolls sideways on narrow screens. */
export function FilterRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="scroll-row -mx-4 gap-2 px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors sm:h-10",
              active
                ? "border-brand-800 bg-brand-800 text-white"
                : "border-ink-200 bg-white text-ink-700 hover:border-brand-300 hover:text-brand-800",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

type Tone = "good" | "wait" | "bad" | "info" | "closed";

const toneStyles: Record<Tone, string> = {
  good: "bg-emerald-50 text-emerald-800 before:bg-emerald-600",
  wait: "bg-saffron-100 text-saffron-900 before:bg-saffron-500",
  bad: "bg-red-50 text-red-800 before:bg-red-600",
  info: "bg-sky-50 text-sky-900 before:bg-sky-600",
  closed: "bg-ink-100 text-ink-700 before:bg-ink-400",
};

// API enum → what a person would call it.
const statuses: Record<string, { label: string; tone: Tone }> = {
  PENDING_PAYMENT: { label: "Awaiting payment", tone: "wait" },
  CONFIRMED: { label: "Confirmed", tone: "good" },
  COMPLETED: { label: "Completed", tone: "closed" },
  EXPIRED: { label: "Expired", tone: "closed" },
  CANCELLED_BY_CUSTOMER: { label: "Cancelled by customer", tone: "bad" },
  CANCELLED_BY_VENDOR: { label: "Cancelled by vendor", tone: "bad" },
  REFUNDED: { label: "Refunded", tone: "info" },
  PARTIALLY_REFUNDED: { label: "Partly refunded", tone: "info" },
  CREATED: { label: "Created", tone: "info" },
  SUCCEEDED: { label: "Succeeded", tone: "good" },
  FAILED: { label: "Failed", tone: "bad" },
  PENDING: { label: "Pending", tone: "wait" },
  REVERSED: { label: "Reversed", tone: "info" },
  PROCESSING: { label: "Processing", tone: "wait" },
  PROCESSED: { label: "Processed", tone: "good" },
  RECEIVED: { label: "Received", tone: "closed" },
  DEAD: { label: "Gave up retrying", tone: "bad" },
  ACTIVE: { label: "Active", tone: "good" },
  SUSPENDED: { label: "Suspended", tone: "bad" },
  INCOMPLETE: { label: "Incomplete", tone: "wait" },
  RESTRICTED: { label: "Restricted", tone: "bad" },
};

export function statusLabel(status: string): string {
  const known = statuses[status]?.label;
  if (known) return known;
  const text = status.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function Badge({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold before:h-1.5 before:w-1.5 before:rounded-full before:content-['']",
        toneStyles[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <Badge tone={statuses[status]?.tone ?? "closed"} className={className}>
      {statusLabel(status)}
    </Badge>
  );
}

type AlertTone = "info" | "success" | "warning" | "error";

const alertTones: Record<AlertTone, { box: string; icon: IconName }> = {
  info: { box: "bg-sky-50 text-sky-950 [&>svg]:text-sky-700", icon: "info" },
  success: {
    box: "bg-emerald-50 text-emerald-950 [&>svg]:text-emerald-700",
    icon: "check",
  },
  warning: {
    box: "bg-saffron-100 text-saffron-900 [&>svg]:text-saffron-700",
    icon: "clock",
  },
  error: { box: "bg-red-50 text-red-950 [&>svg]:text-red-700", icon: "alert" },
};

export function Alert({
  tone = "info",
  title,
  children,
  action,
}: {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const isError = tone === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      className={cn(
        "flex animate-fade-in gap-3 rounded-xl px-4 py-3 text-sm",
        alertTones[tone].box,
      )}
    >
      <Icon name={alertTones[tone].icon} className="mt-px h-5 w-5" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className="[overflow-wrap:anywhere]">{children}</div>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}

/** Props that link a control to its error/hint text for screen readers. */
export function fieldA11y(
  id: string,
  error?: string | null,
  hintId?: string,
): {
  id: string;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
} {
  const describedBy = [error ? `${id}-error` : null, hintId ?? null]
    .filter(Boolean)
    .join(" ");
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy || undefined,
  };
}

export function FieldError({
  id,
  message,
}: {
  id: string;
  message?: string | null;
}) {
  if (!message) return null;
  return (
    <p
      id={`${id}-error`}
      className="mt-1.5 animate-fade-in text-sm font-medium text-red-700"
    >
      {message}
    </p>
  );
}

export function LoadMoreButton({
  hasMore,
  loading,
  onClick,
  label = "Load more",
}: {
  hasMore: boolean;
  loading: boolean;
  onClick: () => void;
  label?: string;
}) {
  if (!hasMore) return null;
  return (
    <div className="mt-6 flex justify-center">
      <Button variant="outline" onClick={onClick} loading={loading}>
        {label}
      </Button>
    </div>
  );
}

/**
 * Table that collapses into labelled rows below 768px. Give each <Td> the
 * same label as its column so the collapsed layout stays readable.
 */
export function DataTable({
  columns,
  children,
}: {
  columns: readonly { label: string; align?: "right" }[];
  children: ReactNode;
}) {
  return (
    <div className="md:overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className={column.align === "right" ? "!text-right" : undefined}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Td({
  label,
  align,
  className,
  children,
}: {
  label: string;
  align?: "right";
  className?: string;
  children?: ReactNode;
}) {
  return (
    <td
      data-label={label}
      className={cn(align === "right" && "md:text-right", className)}
    >
      {children}
    </td>
  );
}

/** Short record id; the full value stays available on hover and to copy. */
export function Ref({ id }: { id: string }) {
  return (
    <span title={id} className="tabular-nums tracking-wide text-ink-600">
      {id.slice(0, 8)}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-panel bg-ink-50 px-6 py-12 text-center">
      {/* An empty day column: the brand mark with nothing booked. */}
      <svg viewBox="0 0 56 56" aria-hidden="true" className="mb-5 h-14 w-14">
        <rect x="6" y="6" width="44" height="10" rx="3" className="fill-ink-200" />
        <rect
          x="7"
          y="21"
          width="42"
          height="14"
          rx="3"
          strokeWidth="2"
          strokeDasharray="5 4"
          className="fill-white stroke-saffron-500"
        />
        <rect x="6" y="40" width="44" height="10" rx="3" className="fill-ink-200" />
      </svg>
      <p className="text-title font-bold text-ink-900">{title}</p>
      {description ? (
        <p className="mt-1 max-w-md text-sm text-ink-600 [overflow-wrap:anywhere]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function PageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-ink-600"
    >
      <Spinner className="h-7 w-7 text-brand-700" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

/** Placeholder rows that hold the space a list or table is about to fill. */
export function ListSkeleton({
  rows = 4,
  label = "Loading…",
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="divide-y divide-ink-100">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex items-center gap-6 py-4">
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-2/3 max-w-xs" />
              <div className="skeleton h-3 w-1/3 max-w-[10rem]" />
            </div>
            <div className="skeleton h-6 w-24 rounded-full" />
            <div className="skeleton hidden h-4 w-20 sm:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
