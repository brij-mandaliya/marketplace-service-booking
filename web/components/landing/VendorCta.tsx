"use client";

import { ButtonLink } from "@/components/ui";
import { useAuth } from "@/lib/auth";

type Variant = Parameters<typeof ButtonLink>[0]["variant"];

/** Sends vendors to their studio and everyone else to vendor sign-up. */
export function VendorCta({
  variant = "inverse",
  size = "lg",
  className,
}: {
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const { user } = useAuth();
  const isVendor = user?.role === "VENDOR";
  return (
    <ButtonLink
      href={isVendor ? "/vendor" : "/register?role=vendor"}
      variant={variant}
      size={size}
      className={className}
    >
      {isVendor ? "Open your studio" : "Offer your services"}
    </ButtonLink>
  );
}
