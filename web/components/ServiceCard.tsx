import Link from "next/link";

import { CategoryArt } from "@/components/catalog/CategoryArt";
import { Badge } from "@/components/ui";
import { formatDuration, formatMoney } from "@/lib/format";
import type { Service } from "@/lib/types";

export function ServiceCard({ service }: { service: Service }) {
  return (
    <Link
      href={`/services/${service.id}`}
      className="group panel flex h-full flex-col overflow-hidden transition-[border-color,box-shadow] duration-200 hover:border-brand-300 hover:shadow-raised"
    >
      <CategoryArt category={service.category} className="h-40 py-4" />
      <div className="flex flex-1 flex-col p-5">
        <p className="flex items-center justify-between gap-3 text-sm text-ink-600">
          <span className="truncate">{service.category}</span>
          <span className="shrink-0">
            {formatDuration(service.duration_minutes)}
          </span>
        </p>
        <h3 className="mt-1.5 text-title font-bold text-ink-950 transition-colors group-hover:text-brand-700">
          {service.title}
        </h3>
        {service.description ? (
          <p className="mt-1.5 line-clamp-2 text-sm text-ink-600">
            {service.description}
          </p>
        ) : null}
        <div className="mt-auto flex items-end justify-between gap-4 pt-5">
          <p className="min-w-0 truncate text-sm font-medium text-ink-700">
            {service.vendor_display_name ?? "Verified vendor"}
          </p>
          <p className="shrink-0 text-title font-bold tabular-nums text-ink-950">
            {formatMoney(service.price_minor, service.currency)}
          </p>
        </div>
        {!service.is_active ? (
          <div className="mt-3">
            <Badge tone="closed">Not bookable</Badge>
          </div>
        ) : null}
      </div>
    </Link>
  );
}
