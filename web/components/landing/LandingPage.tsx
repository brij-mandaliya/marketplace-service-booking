import Link from "next/link";
import type { ReactNode } from "react";

import { CategoryArt } from "@/components/catalog/CategoryArt";
import { DayBoard } from "@/components/catalog/DayBoard";
import { Icon, type IconName } from "@/components/icons";
import {
  CUSTOMER_BENEFITS,
  FAQ,
  HOLD_MINUTES,
  JOURNEY,
  PROBLEMS,
  TRUST,
  VENDOR_BENEFITS,
  VENDOR_STEPS,
} from "@/components/landing/content";
import { Showcase } from "@/components/landing/Showcase";
import { VendorCta } from "@/components/landing/VendorCta";
import {
  HeldCard,
  HoldVisual,
  PayoutVisual,
  RefundVisual,
  SlotVisual,
} from "@/components/landing/Visuals";
import { ButtonLink, cn } from "@/components/ui";
import { SERVICE_CATEGORIES } from "@/lib/categories";
import type { Service } from "@/lib/types";

/* A faint column every hour: the page is drawn on a day planner. */
const HOUR_GRID =
  "bg-[repeating-linear-gradient(90deg,rgb(255_255_255/0.05)_0_1px,transparent_1px_96px)]";

function Intro({
  eyebrow,
  title,
  lead,
  id,
  dark = false,
  className,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  id: string;
  dark?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("max-w-2xl", className)}>
      <p
        className={cn(
          "flex items-center gap-2 text-sm font-semibold",
          dark ? "text-saffron-300" : "text-brand-700",
        )}
      >
        <span aria-hidden="true" className="h-2 w-5 rounded-full bg-saffron-400" />
        {eyebrow}
      </p>
      <h2
        id={id}
        className={cn(
          "mt-3 text-heading font-bold",
          dark ? "text-white" : "text-ink-950",
        )}
      >
        {title}
      </h2>
      {lead ? (
        <p className={cn("mt-4 text-lg", dark ? "text-brand-100" : "text-ink-600")}>
          {lead}
        </p>
      ) : null}
    </div>
  );
}

function Hero({ services }: { services: readonly Service[] }) {
  return (
    <section
      aria-labelledby="hero-title"
      className={cn("relative overflow-hidden bg-brand-900 text-white", HOUR_GRID)}
    >
      <div className="shell grid grid-cols-[minmax(0,1fr)] items-center gap-12 py-14 sm:py-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-16 lg:py-24">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm text-brand-100">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-saffron-400" />
            A marketplace for local services
          </p>
          <h1 id="hero-title" className="mt-6 text-display font-bold">
            See who’s free.
            <br />
            <span className="text-saffron-300">Book the time.</span>
            <br />
            Pay once.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-brand-100">
            Live openings from approved cleaners, trainers, tutors and more.
            Your chosen time is held while you pay, and the vendor is paid
            only after the work is done.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/services" variant="accent" size="lg" className="px-6">
              Browse services
              <Icon name="arrowRight" className="h-5 w-5" />
            </ButtonLink>
            <VendorCta variant="inverseOutline" className="px-6" />
          </div>
          <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-sm text-brand-100">
            {["Admin-approved vendors", "Payments through Stripe", "Automatic refunds"].map(
              (item) => (
                <li key={item} className="flex items-center gap-2">
                  <Icon name="check" className="h-4 w-4 text-saffron-400" />
                  {item}
                </li>
              ),
            )}
          </ul>
        </div>

        <div className="relative">
          <DayBoard services={services} />
          <HeldCard className="absolute -bottom-14 -left-8 hidden xl:flex" />
        </div>
      </div>
    </section>
  );
}

function Categories() {
  return (
    <section aria-labelledby="categories-title" className="border-b border-ink-200">
      <div className="shell py-10 sm:py-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="categories-title" className="text-title font-bold text-ink-950">
            Start with what you need
          </h2>
          <Link href="/services" className="link text-sm">
            All services
          </Link>
        </div>
        <ul className="scroll-row -mx-4 mt-5 gap-3 px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0 sm:pb-0 lg:grid-cols-7">
          {SERVICE_CATEGORIES.map((category) => (
            <li key={category} className="w-36 shrink-0 sm:w-auto">
              <Link
                href={`/services?category=${encodeURIComponent(category)}`}
                className="group flex h-full flex-col rounded-panel border border-ink-200 bg-white p-1.5 transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-raised"
              >
                <CategoryArt category={category} className="h-20 rounded-[11px]" />
                <span className="flex flex-1 items-center justify-between gap-1 px-2 pb-1.5 pt-2.5 text-sm font-semibold leading-tight text-ink-900">
                  {category}
                  <Icon
                    name="arrowRight"
                    className="h-4 w-4 text-ink-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700"
                  />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Problems() {
  return (
    <section aria-labelledby="problems-title" className="bg-white">
      <div className="shell grid grid-cols-[minmax(0,1fr)] gap-10 py-16 sm:py-24 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <Intro
          id="problems-title"
          eyebrow="Why it exists"
          title="Booking a local pro shouldn’t take five messages."
          lead="Finding a time, agreeing a price, paying and sorting out a cancellation usually happens over calls and chats. ServiceBooking turns each of those into something the app simply handles."
          className="reveal lg:sticky lg:top-28 lg:self-start"
        />
        <div>
          <div
            aria-hidden="true"
            className="hidden grid-cols-[minmax(0,1fr)_24px_minmax(0,1.25fr)] gap-6 pb-3 text-xs font-semibold uppercase tracking-wide text-ink-500 sm:grid"
          >
            <span>The usual way</span>
            <span />
            <span>With ServiceBooking</span>
          </div>
          <ul>
            {PROBLEMS.map((item) => (
              <li
                key={item.before}
                className="reveal grid gap-2 border-t border-ink-200 py-6 sm:grid-cols-[minmax(0,1fr)_24px_minmax(0,1.25fr)] sm:gap-6"
              >
                <p className="text-ink-500 line-through decoration-ink-300">
                  <span className="sr-only">Instead of: </span>
                  {item.before}
                </p>
                <Icon
                  name="arrowRight"
                  className="hidden h-6 w-6 text-saffron-500 sm:block"
                />
                <p className="font-medium text-ink-900">{item.after}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

const FEATURES: ReadonlyArray<{
  eyebrow: string;
  title: string;
  body: string;
  points: readonly string[];
  visual: ReactNode;
}> = [
  {
    eyebrow: "Live availability",
    title: "Real openings, in your time zone",
    body: "Vendors set their weekly hours once. The app turns them into bookable start times every 30 minutes for the next two weeks, and drops any time that is already taken.",
    points: [
      "Hours are converted to your own time zone",
      "One vendor can never be booked twice for the same time",
    ],
    visual: <SlotVisual />,
  },
  {
    eyebrow: "Checkout",
    title: `Held for ${HOLD_MINUTES} minutes while you pay`,
    body: "The moment you choose a time it is reserved for you, so nobody else can take it while you enter your card details on Stripe Checkout.",
    points: [
      "A live countdown on your booking page",
      "Unpaid holds expire and the time opens up again",
    ],
    visual: <HoldVisual />,
  },
  {
    eyebrow: "Refunds",
    title: "Refunds that work themselves out",
    body: "Cancel from your booking page and the refund is calculated from the time left before the start. If the vendor cancels, you get everything back.",
    points: [
      "More than 24 hours ahead: a full refund",
      "Within 24 hours: half back",
    ],
    visual: <RefundVisual />,
  },
  {
    eyebrow: "Payouts",
    title: "Vendors are paid after the work, not before",
    body: "Customers pay the platform when they book. Once the vendor marks the job done, or two hours after it ends, their share goes to their Stripe payout account.",
    points: [
      "Commission is 15% by default, or a rate the admin sets",
      "Earnings and every transfer are listed in the studio",
    ],
    visual: <PayoutVisual />,
  },
];

const EXTRAS: ReadonlyArray<{ icon: IconName; title: string; body: string }> = [
  {
    icon: "calendar",
    title: "Booking emails",
    body: "Customers get an email when a booking is confirmed and when it is cancelled.",
  },
  {
    icon: "search",
    title: "Search and categories",
    body: "Find services by keyword or across seven categories.",
  },
  {
    icon: "user",
    title: "Three kinds of account",
    body: "Customers, vendors and admins each get a space built for their job.",
  },
  {
    icon: "check",
    title: "Made for phones too",
    body: "Every page works on a small screen, with booking a tap away.",
  },
];

function Features() {
  return (
    <section aria-labelledby="features-title" className="bg-brand-50">
      <div className="shell py-16 sm:py-24">
        <Intro
          id="features-title"
          eyebrow="What it does"
          title="Everything between “who’s free?” and “paid”."
          lead="Four things do most of the work: live availability, a hold while you pay, refunds that calculate themselves and payouts that wait for the job to be done."
          className="reveal"
        />

        <div className="mt-14 space-y-16 sm:mt-20 sm:space-y-24">
          {FEATURES.map((feature, index) => (
            <article
              key={feature.title}
              className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-2 lg:gap-16"
            >
              <div className={cn("reveal", index % 2 === 1 && "lg:order-2")}>
                <p className="text-sm font-semibold text-brand-700">
                  {feature.eyebrow}
                </p>
                <h3 className="mt-2 text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-ink-950">
                  {feature.title}
                </h3>
                <p className="mt-4 max-w-lg text-ink-700">{feature.body}</p>
                <ul className="mt-5 space-y-2.5">
                  {feature.points.map((point) => (
                    <li key={point} className="flex gap-3 text-ink-800">
                      <Icon name="check" className="mt-0.5 h-5 w-5 text-brand-600" />
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
              <div
                className={cn(
                  "reveal mx-auto w-full max-w-md transition-transform duration-300 hover:-translate-y-1",
                  index % 2 === 1 && "lg:order-1",
                )}
              >
                {feature.visual}
              </div>
            </article>
          ))}
        </div>

        <ul className="mt-20 grid gap-x-10 gap-y-8 border-t border-brand-100 pt-12 sm:grid-cols-2 lg:grid-cols-4">
          {EXTRAS.map((extra) => (
            <li key={extra.title} className="reveal">
              <span className="grid h-10 w-10 place-items-center rounded-control bg-white text-brand-700 shadow-raised">
                <Icon name={extra.icon} className="h-5 w-5" />
              </span>
              <h3 className="mt-4 font-bold text-ink-950">{extra.title}</h3>
              <p className="mt-1 text-sm text-ink-600">{extra.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Journey() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="journey-title"
      className="scroll-mt-16 bg-white"
    >
      <div className="shell py-16 sm:py-24">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <Intro
            id="journey-title"
            eyebrow="How it works"
            title="A booking, minute by minute."
            lead="Five minutes from search to a confirmed booking. Everything after that happens on its own."
            className="reveal"
          />
          <p className="text-sm text-ink-500 lg:max-w-[260px] lg:text-right">
            Example: a Saturday appointment from 9:00 to 11:00.
          </p>
        </div>

        <ol className="mt-12 grid gap-0 lg:grid-cols-5 lg:gap-4">
          {JOURNEY.map((step, index) => {
            const quick = index < 3;
            return (
              <li
                key={step.title}
                className="reveal relative border-l-[3px] border-ink-200 pb-8 pl-6 last:pb-0 lg:border-l-0 lg:pb-0 lg:pl-0"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -left-[3px] top-0 h-7 w-[3px] lg:static lg:block lg:h-2 lg:w-full lg:rounded-full",
                    quick ? "bg-saffron-400" : "bg-brand-700",
                  )}
                />
                <p
                  className={cn(
                    "text-sm font-bold tabular-nums lg:mt-4",
                    quick ? "text-saffron-700" : "text-brand-700",
                  )}
                >
                  {step.time}
                </p>
                <h3 className="mt-1 text-title font-bold text-ink-950">
                  {step.title}
                </h3>
                <p className="mt-2 text-ink-600">{step.body}</p>
              </li>
            );
          })}
        </ol>

        <div className="mt-12 flex flex-wrap items-center gap-3">
          <ButtonLink href="/services" size="lg">
            Find a time
          </ButtonLink>
          <ButtonLink href="#faq" variant="ghost" size="lg">
            Read the FAQ
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

function Product() {
  return (
    <section
      id="product"
      aria-labelledby="product-title"
      className="scroll-mt-16 border-y border-ink-200 bg-ink-50"
    >
      <div className="shell py-16 sm:py-24">
        <Intro
          id="product-title"
          eyebrow="Inside the product"
          title="One app for customers, vendors and admins."
          lead="These are the real screens: the same ones you’ll use after signing up."
          className="reveal mb-10"
        />
        <Showcase />
      </div>
    </section>
  );
}

function Audiences() {
  return (
    <section
      id="vendors"
      aria-labelledby="audiences-title"
      className="scroll-mt-16 bg-white"
    >
      <div className="shell py-16 sm:py-24">
        <Intro
          id="audiences-title"
          eyebrow="Who it’s for"
          title="Built for both sides of the booking."
          className="reveal"
        />
        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
          <article className="reveal flex flex-col rounded-[22px] bg-brand-50 p-7 sm:p-10">
            <h3 className="text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-ink-950">
              For customers
            </h3>
            <p className="mt-2 text-ink-600">
              Book a cleaner, a coach or a tutor the way you’d book a table.
            </p>
            <ul className="mt-7 space-y-3.5">
              {CUSTOMER_BENEFITS.map((item) => (
                <li key={item} className="flex gap-3 text-ink-800">
                  <Icon name="check" className="mt-0.5 h-5 w-5 text-brand-600" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-9">
              <ButtonLink href="/services" size="lg">
                Browse services
              </ButtonLink>
            </div>
          </article>

          <article
            className={cn(
              "reveal flex flex-col rounded-[22px] bg-brand-900 p-7 text-white sm:p-10",
              HOUR_GRID,
            )}
          >
            <h3 className="text-[1.75rem] font-bold leading-tight tracking-[-0.02em]">
              For vendors
            </h3>
            <p className="mt-2 text-brand-100">
              Publish your hours and let the bookings, payments and payouts run
              themselves.
            </p>
            <ol className="mt-7 grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-4">
              {VENDOR_STEPS.map((step, index) => (
                <li key={step}>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "block h-2 rounded-full",
                      index === VENDOR_STEPS.length - 1
                        ? "bg-saffron-400"
                        : "bg-brand-600",
                    )}
                  />
                  <span className="mt-2 block text-sm font-semibold">
                    <span className="text-brand-300">{index + 1}.</span> {step}
                  </span>
                </li>
              ))}
            </ol>
            <ul className="mt-8 space-y-3.5">
              {VENDOR_BENEFITS.map((item) => (
                <li key={item} className="flex gap-3 text-brand-50">
                  <Icon name="check" className="mt-0.5 h-5 w-5 text-saffron-400" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-9">
              <VendorCta />
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

function Trust() {
  return (
    <section aria-labelledby="trust-title" className="bg-brand-950 text-white">
      <div className="shell py-16 sm:py-24">
        <Intro
          id="trust-title"
          eyebrow="Security and reliability"
          title="Careful with money, time and accounts."
          lead="A booking app is only as good as its handling of payments. Here is what happens behind the screens."
          dark
          className="reveal"
        />
        <ul className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {TRUST.map((item) => (
            <li key={item.title} className="reveal border-t border-white/15 pt-6">
              <Icon name={item.icon} className="h-6 w-6 text-saffron-400" />
              <h3 className="mt-4 text-title font-bold">{item.title}</h3>
              <p className="mt-2 text-brand-100">{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16 bg-white">
      <div className="shell grid grid-cols-[minmax(0,1fr)] gap-10 py-16 sm:py-24 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Intro
            id="faq-title"
            eyebrow="FAQ"
            title="Questions, answered."
            lead="The rules below are the ones the app enforces, not just promises."
            className="reveal"
          />
          <ButtonLink href="/register" variant="outline" className="mt-8">
            Create a free account
          </ButtonLink>
        </div>
        <div className="divide-y divide-ink-200 border-y border-ink-200">
          {FAQ.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left text-lg font-semibold text-ink-950 transition-colors hover:text-brand-700 [&::-webkit-details-marker]:hidden">
                {item.q}
                <Icon
                  name="plus"
                  className="h-5 w-5 text-brand-600 transition-transform duration-200 group-open:rotate-45"
                />
              </summary>
              <p className="max-w-2xl pb-6 pr-10 text-ink-700">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section
      aria-labelledby="cta-title"
      className={cn("bg-brand-900 text-white", HOUR_GRID)}
    >
      <div className="shell flex flex-col items-start gap-10 py-16 sm:py-24 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <h2 id="cta-title" className="text-display font-bold">
            Your next open time is{" "}
            <span className="text-saffron-300">a tap away.</span>
          </h2>
          <p className="mt-5 text-lg text-brand-100">
            Browse without an account. Sign up when you’re ready to book, or
            when you’re ready to sell your hours.
          </p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <ButtonLink href="/services" variant="accent" size="lg" className="px-6">
            Browse services
          </ButtonLink>
          <VendorCta variant="inverseOutline" className="px-6" />
        </div>
      </div>
    </section>
  );
}

export function LandingPage({ services }: { services: readonly Service[] }) {
  return (
    <>
      <Hero services={services} />
      <Categories />
      <Problems />
      <Features />
      <Journey />
      <Product />
      <Audiences />
      <Trust />
      <Faq />
      <FinalCta />
    </>
  );
}
