import localFont from "next/font/local";

// Anek Latin (Ek Type, SIL OFL). Self-hosted so builds need no network access
// and the CSP can keep font-src at 'self'. The rupee sign sits in the
// latin-ext range, so it ships as its own ~1 KB file; the full latin-ext file
// is only downloaded when a name actually uses those characters.

const main = localFont({
  src: "./fonts/anek-latin.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-anek",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212",
    },
  ],
});

const rupee = localFont({
  src: "./fonts/anek-latin-rupee.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-anek-rupee",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+20B9" }],
});

const extended = localFont({
  src: "./fonts/anek-latin-ext.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-anek-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20B8, U+20BA-20C0, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

export const fontVariables = [main, rupee, extended]
  .map((font) => font.variable)
  .join(" ");
