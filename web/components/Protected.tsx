"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { Alert, Button, ButtonLink, PageLoader } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { Role } from "@/lib/types";

/**
 * Client-side guard. middleware.ts already bounces visitors without a session
 * marker; this handles expired sessions and role checks. The API enforces
 * authorization regardless.
 */
export function Protected({
  role,
  children,
}: {
  role?: Role;
  children: ReactNode;
}) {
  const { user, loading, error, signedOut, refreshUser } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading || user || error) return;
    // An explicit sign-out goes home; an expired session goes to login.
    router.replace(
      signedOut ? "/" : `/login?next=${encodeURIComponent(pathname)}`,
    );
  }, [loading, user, error, signedOut, router, pathname]);

  if (loading) return <PageLoader />;

  if (!user && error) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <Alert
          tone="error"
          title="We could not reach the server"
          action={
            <Button size="sm" variant="outline" onClick={() => refreshUser()}>
              Try again
            </Button>
          }
        >
          {error}
        </Alert>
      </div>
    );
  }

  if (!user) return null;

  if (role && user.role !== role) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <Alert tone="warning" title="Not available for your account">
          This area is restricted to {role.toLowerCase()} accounts. You are
          signed in as a {user.role.toLowerCase()}.
        </Alert>
        <div className="mt-4 flex gap-2">
          <ButtonLink href="/services" variant="outline">
            Back to catalog
          </ButtonLink>
          <ButtonLink href="/bookings">My bookings</ButtonLink>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
