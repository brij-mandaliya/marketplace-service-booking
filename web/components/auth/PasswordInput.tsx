"use client";

import { forwardRef, useState, type InputHTMLAttributes } from "react";

import { Input } from "@/components/ui";

/** Password field with a show/hide control. */
export const PasswordInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "type">
>(function PasswordInput(props, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        ref={ref}
        {...props}
        type={visible ? "text" : "password"}
        className="pr-16"
      />
      <button
        type="button"
        aria-pressed={visible}
        onClick={() => setVisible((value) => !value)}
        className="absolute inset-y-0 right-0 rounded-control px-3.5 text-sm font-semibold text-brand-700 hover:text-brand-900 focus-visible:-outline-offset-2"
      >
        {visible ? "Hide" : "Show"}
        <span className="sr-only"> password</span>
      </button>
    </div>
  );
});
PasswordInput.displayName = "PasswordInput";
