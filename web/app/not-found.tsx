import type { Metadata } from "next";

import { PageShell } from "@/components/PageShell";
import { ButtonLink, EmptyState } from "@/components/ui";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <PageShell>
      <h1 className="sr-only">Page not found</h1>
      <EmptyState
        title="We could not find that page"
        description="The link may be broken, or the page may have been removed."
        action={<ButtonLink href="/services">Browse services</ButtonLink>}
      />
    </PageShell>
  );
}
