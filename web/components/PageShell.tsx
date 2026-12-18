import type { ReactNode } from "react";

/** Content column and vertical rhythm for every page except the home page. */
export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="shell animate-page-in pb-20 pt-8 sm:pb-28 sm:pt-12">
      {children}
    </div>
  );
}
