"use client";

import Link from "next/link";

import { Mark } from "@/components/icons";
import { useAuth } from "@/lib/auth";

type FooterLink = { href: string; label: string };

export function SiteFooter() {
  const { user } = useAuth();

  const columns: Array<{ title: string; links: FooterLink[] }> = [
    {
      title: "Marketplace",
      links: [
        { href: "/services", label: "Browse services" },
        { href: "/#how-it-works", label: "How it works" },
        { href: "/#faq", label: "FAQ" },
      ],
    },
    {
      title: "Vendors",
      links:
        user?.role === "VENDOR"
          ? [{ href: "/vendor", label: "Vendor studio" }]
          : [
              { href: "/#vendors", label: "Why sell here" },
              { href: "/register?role=vendor", label: "Offer your services" },
            ],
    },
    {
      title: "Account",
      links: user
        ? [
            { href: "/bookings", label: "Your bookings" },
            ...(user.role === "ADMIN" ? [{ href: "/admin", label: "Admin console" }] : []),
          ]
        : [
            { href: "/login", label: "Log in" },
            { href: "/register", label: "Create an account" },
            { href: "/reset-password", label: "Reset password" },
          ],
    },
  ];

  return (
    <footer className="border-t border-ink-200 bg-ink-50">
      <div className="shell grid grid-cols-[minmax(0,1fr)] gap-10 py-12 md:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)]">
        <div className="max-w-sm">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-lg"
            aria-label="ServiceBooking home"
          >
            <Mark className="h-7 w-7" />
            <span className="font-bold text-ink-950">ServiceBooking</span>
          </Link>
          <p className="mt-3 text-sm text-ink-600">
            Live openings from approved local vendors. Payments are held by the
            platform and paid out after the service.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {columns.map((column) => (
            <div key={column.title}>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                {column.title}
              </h2>
              <ul className="mt-3 space-y-1 text-sm">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="inline-block py-1.5 font-medium text-ink-700 transition-colors hover:text-brand-700"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="shell flex flex-col gap-2 border-t border-ink-200 py-6 text-xs text-ink-500 sm:flex-row sm:justify-between">
        <p>© {new Date().getFullYear()} ServiceBooking. All rights reserved.</p>
        <p>Payments by Stripe. Built with FastAPI and Next.js.</p>
      </div>
    </footer>
  );
}
