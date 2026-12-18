import type { Metadata } from "next";

import { FAQ } from "@/components/landing/content";
import { LandingPage } from "@/components/landing/LandingPage";
import { SITE_URL } from "@/lib/config";
import { serverFetch } from "@/lib/server-api";
import type { ServiceListResponse } from "@/lib/types";

// The hero's day board shows live openings, so render per request.
export const dynamic = "force-dynamic";

const TITLE = "ServiceBooking: see who’s free, book the time, pay once";
const DESCRIPTION =
  "Book admin-approved local services with live availability, a 15-minute hold while you pay, automatic refunds and vendor payouts through Stripe.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/" },
};

const structuredData = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "ServiceBooking",
    url: SITE_URL,
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/services?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  },
];

export default async function HomePage() {
  const result = await serverFetch<ServiceListResponse>("/services?limit=4");
  return (
    <>
      <script
        type="application/ld+json"
        // Static content from this repository, escaped so it cannot close the tag.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <LandingPage services={result.ok ? result.data.items : []} />
    </>
  );
}
