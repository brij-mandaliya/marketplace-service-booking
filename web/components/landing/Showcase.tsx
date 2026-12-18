"use client";

import Image from "next/image";
import { useState } from "react";

import { Icon } from "@/components/icons";
import { panelId, tabId, TabList } from "@/components/Tabs";

type ShotId = "pick" | "booking" | "vendor" | "admin";

const SHOTS: ReadonlyArray<{
  id: ShotId;
  label: string;
  path: string;
  src: string;
  alt: string;
  title: string;
  points: readonly string[];
}> = [
  {
    id: "pick",
    label: "Pick a time",
    path: "/services/…",
    src: "/showcase/pick-a-time.webp",
    alt: "A service page with a row of days, open start times and the price beside a Book this slot button.",
    title: "Choose a day, then a time",
    points: [
      "Open times come straight from the vendor’s weekly hours",
      "Shown in your own time zone",
      "Price, length and vendor details beside the times",
    ],
  },
  {
    id: "booking",
    label: "Track a booking",
    path: "/bookings/…",
    src: "/showcase/booking.webp",
    alt: "A confirmed booking with its date, a progress bar from slot reserved to appointment, the price and the cancellation policy.",
    title: "One page for every booking",
    points: [
      "Progress from reserved to paid to done",
      "A live countdown while a slot is held",
      "Cancel and see exactly what comes back",
    ],
  },
  {
    id: "vendor",
    label: "Vendor studio",
    path: "/vendor",
    src: "/showcase/vendor-studio.webp",
    alt: "The vendor studio with total earnings, incoming bookings, services and weekly availability for each day.",
    title: "Run the business from one screen",
    points: [
      "Earnings, paid out and still processing",
      "Incoming bookings with one-click completion",
      "Services and weekly hours side by side",
    ],
  },
  {
    id: "admin",
    label: "Admin console",
    path: "/admin",
    src: "/showcase/admin-console.webp",
    alt: "The admin console with tabs for vendors, payments, refunds, webhooks and the audit log, and a platform commission setting.",
    title: "Oversight for the people who run it",
    points: [
      "Approve or suspend vendors",
      "Set the platform and per-vendor commission",
      "Payments, refunds, webhooks and an audit log",
    ],
  },
];

const ID = "showcase";

export function Showcase() {
  const [selected, setSelected] = useState<ShotId>("pick");
  const shot = SHOTS.find((item) => item.id === selected) ?? SHOTS[0];

  return (
    <div>
      <TabList
        items={SHOTS}
        selected={selected}
        onSelect={setSelected}
        label="Product screens"
        idPrefix={ID}
      />
      <div
        role="tabpanel"
        id={panelId(ID, shot.id)}
        aria-labelledby={tabId(ID, shot.id)}
        className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-12"
      >
        <div className="relative">
          <figure
            key={shot.id}
            className="animate-page-in overflow-hidden rounded-panel border border-ink-200 bg-white shadow-overlay"
          >
            <div className="flex items-center gap-3 border-b border-ink-200 bg-ink-50 px-4 py-2.5">
              <span aria-hidden="true" className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-ink-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-ink-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-ink-300" />
              </span>
              <span className="min-w-0 flex-1 truncate rounded-md bg-white px-3 py-1 text-xs text-ink-500">
                {shot.path}
              </span>
            </div>
            <Image
              src={shot.src}
              alt={shot.alt}
              width={1280}
              height={773}
              sizes="(min-width: 1280px) 860px, (min-width: 1024px) 66vw, 100vw"
              className="h-auto w-full"
            />
          </figure>
          {shot.id === "booking" ? (
            <div className="absolute -bottom-6 -right-3 hidden w-[150px] animate-page-in overflow-hidden rounded-[22px] border-[5px] border-ink-900 bg-white shadow-overlay md:block lg:-right-8 xl:w-[170px]">
              <Image
                src="/showcase/mobile-booking.webp"
                alt="The same booking on a phone, showing a countdown to pay and a Pay now button."
                width={390}
                height={820}
                sizes="170px"
                className="h-auto w-full"
              />
            </div>
          ) : null}
        </div>
        <div className="lg:pt-6">
          <h3 className="text-title font-bold text-ink-950">{shot.title}</h3>
          <ul className="mt-4 space-y-3">
            {shot.points.map((point) => (
              <li key={point} className="flex gap-3 text-ink-700">
                <Icon name="check" className="mt-0.5 h-5 w-5 text-brand-600" />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
