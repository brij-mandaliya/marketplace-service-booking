"use client";

import { useEffect } from "react";

// Replaces the root layout when it fails, so it must render <html>/<body> and
// cannot rely on providers or Tailwind layout from the root.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          display: "grid",
          placeItems: "center",
          minHeight: "100vh",
          margin: 0,
          background: "#ffffff",
          color: "#180d14",
        }}
      >
        <div role="alert" style={{ maxWidth: 480, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, marginBottom: 8 }}>Something went wrong</h1>
          <p style={{ fontSize: 16, color: "#62515c" }}>
            The page failed to load. Please try again.
          </p>
          {error.digest ? (
            <p style={{ fontSize: 13, color: "#75646f" }}>Reference: {error.digest}</p>
          ) : null}
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 16 }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: "12px 16px",
                borderRadius: 10,
                border: 0,
                background: "#671848",
                color: "white",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ padding: "12px 16px", fontWeight: 600, color: "#4a3a44" }}>
              Home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
