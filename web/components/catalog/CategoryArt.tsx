import type { ReactNode } from "react";

import { cn } from "@/components/ui";

/*
 * One flat drawing per category. Light comes from the top left: each object
 * has a base tone, a darker plane on its right and a pale edge on its left.
 */
const art: Record<string, { field: string; drawing: ReactNode }> = {
  "Home Cleaning": {
    field: "bg-[#f3d9e6]",
    drawing: (
      <>
        <path d="M92 60h36c9 0 14 8 14 18v72H78V78c0-10 5-18 14-18Z" fill="#80205b" />
        <path d="M122 60h6c9 0 14 8 14 18v72h-20V60Z" fill="#5b133f" />
        <path d="M78 92h64v34H78z" fill="#fff" />
        <path d="M122 92h20v34h-20z" fill="#ecd3df" />
        <path d="M98 38h24v22H98z" fill="#4d1237" />
        <path d="M84 20h44c6 0 10 4 10 10v10H84V20Z" fill="#ffb932" />
        <path d="M84 40h16c-2 12-10 18-20 20l4-20Z" fill="#f2a10c" />
        <path d="M66 24h18v10H66z" fill="#4d1237" />
        <g fill="#80205b">
          <circle cx="52" cy="22" r="3.5" />
          <circle cx="40" cy="32" r="4.5" />
          <circle cx="50" cy="41" r="3" />
          <circle cx="28" cy="20" r="3" />
          <circle cx="24" cy="42" r="3.5" />
        </g>
        <rect x="84" y="68" width="5" height="18" rx="2.5" fill="#bd5e90" />
      </>
    ),
  },
  "Personal Training": {
    field: "bg-saffron-200",
    drawing: (
      <g transform="rotate(-18 110 78)">
        <path d="M60 70h100v15H60z" fill="#a597a0" />
        <path d="M60 79h100v6H60z" fill="#75646f" />
        <rect x="38" y="34" width="24" height="88" rx="7" fill="#4d1237" />
        <rect x="54" y="34" width="8" height="88" rx="4" fill="#26071b" />
        <rect x="18" y="48" width="20" height="60" rx="6" fill="#80205b" />
        <rect x="158" y="34" width="24" height="88" rx="7" fill="#4d1237" />
        <rect x="174" y="34" width="8" height="88" rx="4" fill="#26071b" />
        <rect x="182" y="48" width="20" height="60" rx="6" fill="#80205b" />
        <path d="M43 42v66M163 42v66" stroke="#bd5e90" strokeWidth="3" strokeLinecap="round" />
      </g>
    ),
  },
  Tutoring: {
    field: "bg-[#d5e6ea]",
    drawing: (
      <>
        <path d="M110 48c-18-14-46-16-72-10v92c26-6 54-4 72 10V48Z" fill="#fff" />
        <path d="M110 48c18-14 46-16 72-10v92c-26-6-54-4-72 10V48Z" fill="#dde9ec" />
        <path d="M30 46h8v84c26-6 54-4 72 10 18-14 46-16 72-10V46h8v96c-30-5-58-3-80 8-22-11-50-13-80-8V46Z" fill="#16566a" />
        <g fill="none" stroke="#7aa7b4" strokeWidth="4" strokeLinecap="round">
          <path d="M52 60c14-2 30 0 42 6M52 78c14-2 30 0 42 6M52 96c10-1 20 0 28 3" />
        </g>
        <circle cx="146" cy="84" r="19" fill="none" stroke="#16566a" strokeWidth="4" />
        <path d="M146 84V65a19 19 0 0 1 17 28l-17-9Z" fill="#ffb932" />
      </>
    ),
  },
  Consulting: {
    field: "bg-[#dfe0f2]",
    drawing: (
      <>
        <path d="M44 28h88c8 0 14 6 14 14v42c0 8-6 14-14 14H78l-22 20V98H44c-8 0-14-6-14-14V42c0-8 6-14 14-14Z" fill="#3b3f8c" />
        <path d="M56 50h62M56 66h42" stroke="#b9bce6" strokeWidth="6" strokeLinecap="round" />
        <path d="M112 72h66c8 0 14 6 14 14v30c0 8-6 14-14 14h-6v18l-20-18h-40c-8 0-14-6-14-14V86c0-8 6-14 14-14Z" fill="#ffb932" />
        <path d="m130 101 10 10 20-20" fill="none" stroke="#4f3100" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  Wellness: {
    field: "bg-[#dcebd9]",
    drawing: (
      <>
        <path d="M110 30c22 24 26 62 0 92-26-30-22-68 0-92Z" fill="#fff" />
        <path d="M110 30c22 24 26 62 0 92V30Z" fill="#f3d9e6" />
        <path d="M70 48c26 8 42 36 40 74-34-8-50-38-40-74Z" fill="#d692b7" />
        <path d="M150 48c-26 8-42 36-40 74 34-8 50-38 40-74Z" fill="#bd5e90" />
        <path d="M38 80c30-4 60 12 72 42-36 10-64-8-72-42Z" fill="#9c3571" />
        <path d="M182 80c-30-4-60 12-72 42 36 10 64-8 72-42Z" fill="#80205b" />
        <path d="M30 134h160" stroke="#2f6b4a" strokeWidth="7" strokeLinecap="round" />
        <path d="M62 148h96" stroke="#7bb08d" strokeWidth="5" strokeLinecap="round" />
      </>
    ),
  },
  Repairs: {
    field: "bg-[#f7dccb]",
    drawing: (
      <>
        <g transform="rotate(42 110 80)">
          <path d="M100 66h20v84c0 6-4 10-10 10s-10-4-10-10V66Z" fill="#62515c" />
          <path d="M111 66h9v84c0 6-4 10-10 10l1-94Z" fill="#33252e" />
          <path d="M82 14v24l14 10h28l14-10V14c14 8 20 22 16 36-4 14-18 24-44 24S70 64 66 50c-4-14 2-28 16-36Z" fill="#75646f" />
        </g>
        <g transform="rotate(-42 110 80)">
          <path d="M104 4h12v66h-12z" fill="#cfc4cb" />
          <path d="M111 4h5v66h-5z" fill="#a597a0" />
          <rect x="94" y="70" width="32" height="76" rx="11" fill="#c2451e" />
          <path d="M112 70h3c6 0 11 5 11 11v54c0 6-5 11-11 11h-3V70Z" fill="#93300f" />
          <path d="M101 84v46" stroke="#f0946f" strokeWidth="4" strokeLinecap="round" />
        </g>
      </>
    ),
  },
  Beauty: {
    field: "bg-[#f9d6d9]",
    drawing: (
      <>
        <circle cx="84" cy="62" r="46" fill="#80205b" />
        <circle cx="84" cy="62" r="36" fill="#fff" />
        <path d="M58 86a36 36 0 0 1 2-51l48 52a36 36 0 0 1-50-1Z" fill="#fbf2f7" />
        <path d="m66 60 20-20M74 74l28-28" stroke="#e8c0d7" strokeWidth="5" strokeLinecap="round" />
        <path d="M76 106h16v36c0 5-3 8-8 8s-8-3-8-8v-36Z" fill="#4d1237" />
        <path d="M148 92h30v56h-30z" fill="#4d1237" />
        <path d="M165 92h13v56h-13z" fill="#26071b" />
        <path d="M152 66h22v26h-22z" fill="#ffb932" />
        <path d="M155 40c10-2 16 4 16 12v14h-16V40Z" fill="#d0342c" />
      </>
    ),
  },
};

const fallback = art.Consulting;

export function CategoryArt({
  category,
  className,
}: {
  category: string;
  className?: string;
}) {
  const { field, drawing } = art[category] ?? fallback;
  return (
    <div
      aria-hidden="true"
      className={cn("flex items-center justify-center overflow-hidden", field, className)}
    >
      <svg
        viewBox="0 0 220 168"
        className="h-full w-full max-w-[280px] transition-transform duration-500 ease-out group-hover:scale-[1.05]"
      >
        {drawing}
      </svg>
    </div>
  );
}
