"use client";

import { Suspense, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { requestPasswordReset } from "@/lib/auth-client";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

export default function ForgotPasswordForm({ emailConfigured }: { emailConfigured: boolean }) {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!emailConfigured) {
      setError("Password reset emails are not configured on this server yet.");
      return;
    }
    startTransition(async () => {
      const res = await requestPasswordReset({
        email,
        redirectTo: "/auth/reset-password",
      });
      if (res.error) {
        // Generic message on every path — never reveal whether the account exists.
        setError("Could not send a reset email. Please try again shortly.");
        return;
      }
      setSubmitted(true);
    });
  }

  if (submitted) {
    return (
      <Card className="p-6 sm:p-8">
        <h1 className="text-xl font-semibold text-slate-900">Check your email</h1>
        <p className="mt-2 text-sm text-slate-500">
          If an account exists for <span className="font-medium text-slate-700">{email}</span>, we&apos;ve sent a
          link to reset your password. It expires in 1 hour.
        </p>
        <p className="mt-4 text-sm text-slate-500">
          <Link href="/auth/signin" className="font-medium text-primary-700 hover:underline">
            Back to sign in
          </Link>
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-6 sm:p-8">
      <h1 className="text-xl font-semibold text-slate-900">Reset your password</h1>
      <p className="mt-1 text-sm text-slate-500">
        Enter the email address linked to your account and we&apos;ll send you a reset link.
      </p>

      {!emailConfigured ? (
        <p role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Password reset emails are not configured on this server yet — contact your administrator.
        </p>
      ) : null}

      <form onSubmit={submit} className="mt-6 flex flex-col gap-4" noValidate>
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </Field>

        {error ? (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <Button type="submit" loading={isPending} loadingLabel="Sending link…" fullWidth>
          Send reset link
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-500">
        Remembered it?{" "}
        <Link href="/auth/signin" className="font-medium text-primary-700 hover:underline">
          Sign in
        </Link>
      </p>
    </Card>
  );
}