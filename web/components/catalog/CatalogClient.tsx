"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { ServiceCard } from "@/components/ServiceCard";
import {
  Button,
  EmptyState,
  FilterRow,
  Input,
  LoadMoreButton,
  RefreshButton,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { SERVICE_CATEGORIES } from "@/lib/categories";
import { useServiceCatalog } from "@/lib/queries/services";
import type { ServiceListResponse } from "@/lib/types";

const ALL = "All";
const CATEGORY_OPTIONS = [ALL, ...SERVICE_CATEGORIES].map((name) => ({
  value: name,
  label: name,
}));

export function CatalogClient({
  initialPage,
  initialQuery = "",
  initialCategory,
}: {
  initialPage?: ServiceListResponse | null;
  initialQuery?: string;
  initialCategory?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [appliedQuery, setAppliedQuery] = useState(initialQuery);
  const [category, setCategory] = useState<string>(initialCategory ?? ALL);
  const resultsRef = useRef<HTMLElement>(null);
  const initialFilters = useRef({
    q: initialQuery || undefined,
    category: initialCategory,
  }).current;

  const filters = useMemo(
    () => ({
      q: appliedQuery.trim() || undefined,
      category: category === ALL ? undefined : category,
    }),
    [appliedQuery, category],
  );

  const {
    data,
    isLoading,
    isFetching,
    isFetchingNextPage,
    error,
    refetch,
    hasNextPage,
    fetchNextPage,
  } = useServiceCatalog(filters, initialPage, initialFilters);

  // Keep the address shareable without a server round trip.
  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (filters.category) params.set("category", filters.category);
    const search = params.toString();
    const next = `${window.location.pathname}${search ? `?${search}` : ""}`;
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, "", next);
    }
  }, [filters]);

  const services = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data],
  );

  const clearSearch = () => {
    setAppliedQuery("");
    setQuery("");
  };

  return (
    <>
      <section className="bg-brand-900 text-white">
        <div className="shell flex flex-col gap-6 py-10 sm:py-12 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-heading font-bold">Browse services</h1>
            <p className="mt-2 max-w-xl text-brand-100">
              Every service here is from an approved vendor, with open times
              you can book straight away.
            </p>
          </div>
          <form
            role="search"
            className="flex w-full flex-col gap-2 sm:flex-row sm:rounded-[14px] sm:bg-white sm:p-1.5 lg:max-w-md"
            onSubmit={(event) => {
              event.preventDefault();
              setAppliedQuery(query);
              resultsRef.current?.scrollIntoView();
            }}
          >
            <div className="relative flex-1">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-500"
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Try “deep cleaning” or “strength”"
                aria-label="Search services"
                className="h-12 border-transparent pl-11 hover:border-transparent sm:h-11"
              />
            </div>
            <Button type="submit" variant="accent" className="px-6 max-sm:h-12">
              Search
            </Button>
          </form>
        </div>
      </section>

      <section
        ref={resultsRef}
        aria-labelledby="catalog-title"
        className="shell scroll-mt-16 py-10 sm:py-14"
      >
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <h2 id="catalog-title" className="text-heading font-bold text-ink-950">
              {category === ALL ? "All services" : category}
            </h2>
            {appliedQuery ? (
              <p className="mt-2 flex flex-wrap items-center gap-2 text-ink-600">
                Results for “{appliedQuery}”
                <button type="button" onClick={clearSearch} className="link text-sm">
                  Clear search
                </button>
              </p>
            ) : (
              <p className="mt-2 text-ink-600">
                The price you see is the price you pay.
              </p>
            )}
          </div>
          <RefreshButton
            onClick={() => refetch()}
            refreshing={isFetching && !isFetchingNextPage}
          />
        </div>

        <div className="mt-6">
          <FilterRow
            label="Filter by category"
            options={CATEGORY_OPTIONS}
            value={category}
            onChange={setCategory}
          />
        </div>

        <div className="mt-8">
          {isLoading ? (
            <CatalogSkeleton />
          ) : error ? (
            <EmptyState
              title="Could not load services"
              description={errorMessage(error, "Please try again.")}
              action={<Button onClick={() => refetch()}>Retry</Button>}
            />
          ) : services.length === 0 ? (
            <EmptyState
              title="No services match those filters"
              description="Try a different category or clear the search."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    clearSearch();
                    setCategory(ALL);
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <>
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {services.map((service) => (
                  <li key={service.id}>
                    <ServiceCard service={service} />
                  </li>
                ))}
              </ul>
              <LoadMoreButton
                hasMore={Boolean(hasNextPage)}
                loading={isFetchingNextPage}
                onClick={() => fetchNextPage()}
                label="Load more services"
              />
            </>
          )}
        </div>
      </section>

    </>
  );
}

function CatalogSkeleton() {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Loading services…</span>
      <div aria-hidden="true" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="panel overflow-hidden">
            <div className="skeleton h-40 rounded-none" />
            <div className="space-y-3 p-5">
              <div className="skeleton h-4 w-1/3" />
              <div className="skeleton h-5 w-4/5" />
              <div className="skeleton h-4 w-2/3" />
              <div className="skeleton ml-auto h-6 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
