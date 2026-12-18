"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Icon, Mark } from "@/components/icons";
import { Button, ButtonLink, cn } from "@/components/ui";
import { useAuth } from "@/lib/auth";

type NavItem = {
  href: string;
  label: string;
  /** Only these roles see the item; null means everyone. */
  roles: readonly string[] | null;
  /** Hidden from these roles. */
  hideFor?: readonly string[];
  /** In-page landing links: shown in the desktop bar from lg up only. */
  wide?: boolean;
};

const navItems: readonly NavItem[] = [
  { href: "/services", label: "Browse", roles: null },
  { href: "/#how-it-works", label: "How it works", roles: null, wide: true },
  {
    href: "/#vendors",
    label: "For vendors",
    roles: null,
    hideFor: ["VENDOR", "ADMIN"],
    wide: true,
  },
  { href: "/bookings", label: "Bookings", roles: null },
  { href: "/vendor", label: "Vendor studio", roles: ["VENDOR"] },
  { href: "/admin", label: "Admin", roles: ["ADMIN"] },
];

const roleLabels = { CUSTOMER: "Customer", VENDOR: "Vendor", ADMIN: "Admin" };

function isActive(href: string, pathname: string) {
  return !href.includes("#") && pathname.startsWith(href);
}

export function SiteHeader() {
  const { user, loading, error, logout } = useAuth();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const handleLogout = async () => {
    await logout();
    // Full navigation avoids a race with Protected's redirect while the auth
    // state is clearing on the current protected page.
    window.location.assign("/");
  };

  const items = navItems.filter(
    (item) =>
      (!item.roles || (user && item.roles.includes(user.role))) &&
      !(user && item.hideFor?.includes(user.role)),
  );

  return (
    <header className="sticky top-0 z-30 border-b border-ink-200 bg-white">
      <div className="shell flex h-16 items-center gap-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg"
          aria-label="ServiceBooking home"
        >
          <Mark />
          <span className="text-base font-bold tracking-tight text-ink-950">
            ServiceBooking
          </span>
        </Link>

        <nav aria-label="Main" className="hidden h-full items-center gap-6 md:flex">
          {items.map((item) => {
            const active = isActive(item.href, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "h-full items-center border-y-[3px] border-t-transparent text-sm font-medium transition-colors",
                  item.wide ? "hidden lg:flex" : "flex",
                  active
                    ? "border-b-brand-700 text-brand-800"
                    : "border-b-transparent text-ink-600 hover:text-ink-950",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto hidden items-center gap-2 md:flex">
          {loading ? (
            <span className="skeleton h-9 w-40" aria-label="Loading account" />
          ) : user ? (
            <>
              <p className="mr-2 max-w-[220px] truncate text-right text-sm leading-tight">
                <span className="font-semibold text-ink-900">
                  {user.full_name}
                </span>
                <span className="block text-xs text-ink-500">
                  {roleLabels[user.role]}
                </span>
              </p>
              <Button variant="outline" size="sm" onClick={handleLogout}>
                Sign out
              </Button>
            </>
          ) : (
            <>
              {error ? (
                <span
                  className="text-xs font-semibold text-saffron-700"
                  title={error}
                >
                  Offline
                </span>
              ) : null}
              <ButtonLink href="/login" variant="ghost" size="sm">
                Log in
              </ButtonLink>
              <ButtonLink href="/register" size="sm">
                Get started
              </ButtonLink>
            </>
          )}
        </div>

        <button
          ref={menuButton}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => setMenuOpen((open) => !open)}
          className="-mr-2 ml-auto grid h-11 w-11 place-items-center rounded-lg text-ink-800 transition-colors hover:bg-ink-100 md:hidden"
        >
          <Icon name={menuOpen ? "close" : "menu"} className="h-6 w-6" />
        </button>
      </div>

      {menuOpen ? (
        <div
          id="mobile-menu"
          className="absolute inset-x-0 top-full animate-fade-in border-b border-ink-200 bg-white shadow-overlay md:hidden"
        >
          <nav aria-label="Main" className="shell py-3">
            {items.map((item) => {
              const active = isActive(item.href, pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    "flex h-12 items-center justify-between border-b border-ink-100 text-base font-semibold last:border-0",
                    active ? "text-brand-700" : "text-ink-900",
                  )}
                >
                  {item.label}
                  <Icon name="arrowRight" className="h-4 w-4 text-ink-400" />
                </Link>
              );
            })}
          </nav>
          <div className="shell border-t border-ink-200 bg-ink-50 py-4">
            {user ? (
              <div className="flex items-center justify-between gap-4">
                <p className="min-w-0 truncate text-sm">
                  <span className="font-semibold">{user.full_name}</span>
                  <span className="block text-xs text-ink-500">
                    {roleLabels[user.role]}
                  </span>
                </p>
                <Button variant="outline" onClick={handleLogout}>
                  Sign out
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <ButtonLink
                  href="/login"
                  variant="outline"
                  onClick={() => setMenuOpen(false)}
                >
                  Log in
                </ButtonLink>
                <ButtonLink href="/register" onClick={() => setMenuOpen(false)}>
                  Get started
                </ButtonLink>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
