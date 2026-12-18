"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { PasswordInput } from "@/components/auth/PasswordInput";
import {
  Alert,
  BackLink,
  Button,
  Card,
  Input,
  Label,
  PageLoader,
} from "@/components/ui";
import { api } from "@/lib/api";

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const requestReset = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api<{ message: string }>(
        "/auth/password-reset/request",
        { method: "POST", body: { email }, auth: false },
      );
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  };

  const confirmReset = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api<{ message: string }>(
        "/auth/password-reset/confirm",
        { method: "POST", body: { token, new_password: password }, auth: false },
      );
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-4">
      <BackLink href="/login">Back to login</BackLink>
      <Card className="sm:p-8">
        <h1 className="text-heading font-bold text-ink-950">
          {token ? "Choose a new password" : "Reset your password"}
        </h1>
        <p className="mt-2 text-ink-600">
          {token
            ? "Enter a new password for your account."
            : "We will email you a secure link if the account exists."}
        </p>

        {message ? (
          <div className="mt-4">
            <Alert tone="success">{message}</Alert>
          </div>
        ) : null}
        {error ? (
          <div className="mt-4">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : null}

        {token ? (
          <form className="mt-6 space-y-5" onSubmit={confirmReset}>
            <div>
              <Label htmlFor="password">New password</Label>
              <PasswordInput
                id="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
            </div>
            <div>
              <Label htmlFor="confirm">Confirm password</Label>
              <PasswordInput
                id="confirm"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                minLength={8}
                required
              />
            </div>
            <Button type="submit" size="lg" className="w-full" loading={loading}>
              Update password
            </Button>
          </form>
        ) : (
          <form className="mt-6 space-y-5" onSubmit={requestReset}>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <Button type="submit" size="lg" className="w-full" loading={loading}>
              Send reset link
            </Button>
          </form>
        )}

      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading…" />}>
      <ResetPasswordInner />
    </Suspense>
  );
}
