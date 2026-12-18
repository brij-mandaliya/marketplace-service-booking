import type { Metadata, Viewport } from "next";

import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { TestModeBanner } from "@/components/TestModeBanner";
import { SITE_URL } from "@/lib/config";
import { fontVariables } from "./fonts";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "ServiceBooking — trusted local services, booked instantly",
    template: "%s · ServiceBooking",
  },
  description:
    "Book vetted local service professionals, pay securely, and manage every booking in one place.",
  applicationName: "ServiceBooking",
  openGraph: {
    type: "website",
    siteName: "ServiceBooking",
    title: "ServiceBooking — trusted local services, booked instantly",
    description:
      "Book vetted local service professionals, pay securely, and manage every booking in one place.",
  },
};

export const viewport: Viewport = {
  themeColor: "#4d1237",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="flex flex-col antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:shadow-overlay"
        >
          Skip to content
        </a>
        <Providers>
          <TestModeBanner />
          <SiteHeader />
          <main id="main" className="w-full flex-1">
            {children}
          </main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
