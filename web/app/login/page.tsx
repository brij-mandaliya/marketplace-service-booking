"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import {
  Alert,
  Button,
  FieldError,
  Input,
  Label,
  PageLoader,
  fieldA11y,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { TEST_MODE } from "@/lib/config";
import { safeNextPath } from "@/lib/redirect";

const schema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

type FormValues = z.infer<typeof schema>;

// Seeded by scripts/seed.py; only offered when payments are simulated.
const DEMO_ACCOUNTS = [
  { role: "Customer", email: "customer1@marketplace.dev", password: "Customer123!" },
  { role: "Vendor", email: "vendor1@marketplace.dev", password: "Vendor123!" },
  { role: "Admin", email: "admin@marketplace.dev", password: "Admin123!" },
];

function LoginInner() {
  const { login } = useAuth();
  const searchParams = useSearchParams();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const user = await login(values.email, values.password);
      const fallback =
        user.role === "VENDOR"
          ? "/vendor"
          : user.role === "ADMIN"
            ? "/admin"
            : "/bookings";
      // Full navigation, not router.push: pages prefetched while signed out
      // sit in the client router cache as middleware redirects to /login.
      // The session is restored from the refresh cookie on load.
      window.location.assign(safeNextPath(searchParams.get("next"), fallback));
    } catch (error) {
      setServerError(errorMessage(error, "Could not sign you in"));
    }
  });

  return (
    <AuthLayout
      heading="Your next booking is one login away."
      intro="Track upcoming appointments, pay for held slots, and manage your vendor studio or admin queue."
    >
      <h1 className="text-heading font-bold text-ink-950">Log in</h1>
      <p className="mt-2 text-ink-600">Use your marketplace account.</p>

      <form className="mt-8 space-y-5" onSubmit={onSubmit} noValidate>
        {serverError ? (
          <Alert tone="error" title="Could not log in">
            {serverError}
          </Alert>
        ) : null}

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
            autoComplete="current-password"
            {...register("password")}
          />
          <FieldError id="password" message={errors.password?.message} />
        </div>

        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Log in
        </Button>
      </form>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/reset-password" className="link">
          Forgot password?
        </Link>
        <Link href="/register" className="link">
          Create an account
        </Link>
      </div>

      {TEST_MODE ? (
        <div className="mt-8 border-t border-ink-200 pt-6">
          <p className="text-sm font-medium text-ink-800">
            Fill in a demo account
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {DEMO_ACCOUNTS.map((account) => (
              <Button
                key={account.role}
                variant="outline"
                size="sm"
                title={account.email}
                onClick={() => {
                  setServerError(null);
                  setValue("email", account.email, { shouldValidate: true });
                  setValue("password", account.password, {
                    shouldValidate: true,
                  });
                }}
              >
                {account.role}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </AuthLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading…" />}>
      <LoginInner />
    </Suspense>
  );
}
