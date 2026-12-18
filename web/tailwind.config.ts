import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Neutrals carry a trace of the brand hue so greys never look borrowed.
        ink: {
          50: "#faf7f9",
          100: "#f3eef1",
          200: "#e6dee3",
          300: "#cfc4cb",
          400: "#a597a0",
          500: "#75646f",
          600: "#62515c",
          700: "#4a3a44",
          800: "#33252e",
          900: "#241720",
          950: "#180d14",
        },
        // Aubergine: actions, links, selection, full-bleed fields.
        brand: {
          50: "#fbf2f7",
          100: "#f5e1ec",
          200: "#e8c0d7",
          300: "#d692b7",
          400: "#bd5e90",
          500: "#9c3571",
          600: "#80205b",
          700: "#671848",
          800: "#4d1237",
          900: "#380c28",
          950: "#26071b",
        },
        // Saffron is reserved for time: open slots, holds, the current moment.
        saffron: {
          50: "#fff8e8",
          100: "#ffedc7",
          200: "#ffdd94",
          300: "#ffcb5c",
          400: "#ffb932",
          500: "#f2a10c",
          700: "#8a5600",
          900: "#4f3100",
        },
      },
      borderRadius: {
        control: "10px",
        panel: "16px",
      },
      boxShadow: {
        raised:
          "0 1px 2px rgb(38 7 27 / 0.05), 0 12px 28px -14px rgb(38 7 27 / 0.22)",
        overlay: "0 24px 64px -16px rgb(38 7 27 / 0.45)",
      },
      fontFamily: {
        sans: [
          "var(--font-anek)",
          "var(--font-anek-rupee)",
          "var(--font-anek-ext)",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
      },
      fontSize: {
        // Anek has a modest x-height, so the scale runs slightly larger.
        xs: ["0.8125rem", { lineHeight: "1.15rem" }],
        sm: ["0.9375rem", { lineHeight: "1.4rem" }],
        base: ["1.0625rem", { lineHeight: "1.6rem" }],
        title: ["1.3125rem", { lineHeight: "1.6rem", letterSpacing: "-0.01em" }],
        heading: [
          "clamp(1.75rem, 1.4rem + 1.4vw, 2.375rem)",
          { lineHeight: "1.08", letterSpacing: "-0.022em" },
        ],
        display: [
          "clamp(2.5rem, 1.6rem + 3.6vw, 4.25rem)",
          { lineHeight: "0.98", letterSpacing: "-0.032em" },
        ],
      },
      keyframes: {
        "page-in": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "none" },
        },
        "sheet-in": {
          from: { opacity: "0", transform: "translateY(18px)" },
          to: { opacity: "1", transform: "none" },
        },
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        shimmer: { to: { backgroundPosition: "-200% 0" } },
        "cell-in": {
          from: { transform: "scaleY(0.2)" },
          to: { transform: "scaleY(1)" },
        },
      },
      animation: {
        "page-in": "page-in 260ms cubic-bezier(0.2, 0.7, 0.2, 1)",
        "sheet-in": "sheet-in 220ms cubic-bezier(0.2, 0.7, 0.2, 1)",
        "fade-in": "fade-in 160ms ease-out",
        shimmer: "shimmer 1.6s linear infinite",
        "cell-in": "cell-in 320ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards",
      },
    },
  },
  plugins: [],
};

export default config;
