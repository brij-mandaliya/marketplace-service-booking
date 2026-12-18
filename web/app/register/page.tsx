"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Icon } from "@/components/icons";
import {
  Alert,
  Button,
  Input,
  Label,
  PageLoader,
  FieldError,
  fieldA11y,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { safeNextPath } from "@/lib/redirect";

const schema = z.object({
  full_name: z
    .string()
    .min(2, "Tell us your name")
    .max(120, "Name is too long"),
  email: z.string().email("Enter a valid email"),
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    .max(128, "Password is too long"),
  role: z.enum(["CUSTOMER", "VENDOR"]),
});

type FormValues = z.infer<typeof schema>;

const ROLES = [
  { value: "CUSTOMER", title: "Book services", body: "Find a time and pay online" },
  { value: "VENDOR", title: "Offer services", body: "Publish hours and get paid" },
] as const;

const PROMISES = [
  "No double bookings, enforced by the database",
  "Payments held until the service is completed",
  "Clear commission and refund rules",
];

function RegisterInner() {
  const { register: signUp } = useAuth();
  const searchParams = useSearchParams();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      role: searchParams.get("role")?.toLowerCase() === "vendor" ? "VENDOR" : "CUSTOMER",
    },
  });

  const role = watch("role");

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const user = await signUp(values);
      const fallback = user.role === "VENDOR" ? "/vendor" : "/bookings";
      // Full navigation, not router.push: pages prefetched while signed out
      // sit in the client router cache as middleware redirects to /login.
      // The session is restored from the refresh cookie on load.
      window.location.assign(safeNextPath(searchParams.get("next"), fallback));
    } catch (error) {
      setServerError(errorMessage(error, "Could not create account"));
    }
  });

  return (
    <AuthLayout
      heading="Book services or sell your time."
      intro="Customers book in their own timezone. Vendors get a studio with services, weekly hours, earnings and automatic payouts."
      aside={
        <ul className="mt-8 space-y-3">
          {PROMISES.map((promise) => (
            <li key={promise} className="flex gap-3">
              <Icon name="check" className="mt-0.5 h-5 w-5 text-saffron-400" />
              {promise}
            </li>
          ))}
        </ul>
      }
    >
      <h1 className="text-heading font-bold text-ink-950">Create account</h1>
      <p className="mt-2 text-ink-600">Takes less than a minute.</p>

      <form className="mt-8 space-y-5" onSubmit={onSubmit} noValidate>
        {serverError ? (
          <Alert tone="error" title="Could not create account">
            {serverError}
          </Alert>
        ) : null}

        <fieldset aria-describedby={role === "VENDOR" ? "role-hint" : undefined}>
          <legend className="label-base">I want to</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {ROLES.map((option) => (
              <label
                key={option.value}
                className="relative cursor-pointer rounded-xl border border-ink-300 p-3.5 transition-colors hover:border-brand-400 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600"
              >
                <input
                  type="radio"
                  value={option.value}
                  className="peer absolute right-3.5 top-4 h-4 w-4 accent-brand-700 focus-visible:outline-none"
                  {...register("role")}
                />
                <span className="block pr-6 text-sm font-bold text-ink-950">
                  {option.title}
                </span>
                <span className="mt-0.5 block text-sm text-ink-600">
                  {option.body}
                </span>
              </label>
            ))}
          </div>
          {role === "VENDOR" ? (
            <p id="role-hint" className="mt-2 text-sm text-ink-600">
              Vendor accounts are reviewed by an admin before publishing.
            </p>
          ) : null}
        </fieldset>

        <div>
          <Label htmlFor="full_name">Full name</Label>
          <Input
            {...fieldA11y("full_name", errors.full_name?.message)}
            autoComplete="name"
            placeholder="Priya Sharma"
            {...register("full_name")}
          />
          <FieldError id="full_name" message={errors.full_name?.message} />
        </div>

        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            {...fieldA11y("email", errors.email?.message)}
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            {...register("email")}
          />
          <FieldError id="email" message={errors.email?.message} />
        </div>

        <div>
          <Label htmlFor="password">Password</Label>
          <PasswordInput
            {...fieldA11y("password", errors.password?.message)}
            autoComplete="new-password"
            placeholder="At least 8 characters"
            {...register("password")}
          />
          <FieldError id="password" message={errors.password?.message} />
        </div>

        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-600">
        Already have an account?{" "}
        <Link href="/login" className="link">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading…" />}>
      <RegisterInner />
    </Suspense>
  );
}
