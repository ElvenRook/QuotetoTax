"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { requestPasswordReset } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/AuthCard";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

export default function ForgotPasswordForm({ emailConfigured }: { emailConfigured: boolean }) {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [cfToken, setCfToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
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
    if (turnstileEnabled && !cfToken) {
      setError("Please complete the security check below.");
      return;
    }
    startTransition(async () => {
      const res = await requestPasswordReset({
        email,
        redirectTo: "/auth/reset-password",
        fetchOptions: { body: { cfTurnstileToken: cfToken ?? undefined } },
      });
      if (res.error) {
        // Generic message on every path — never reveal whether the account exists.
        setError("Could not send a reset email. Please try again shortly.");
        setCfToken(null);
        if (turnstileEnabled) setWidgetKey((k) => k + 1);
        return;
      }
      setSubmitted(true);
    });
  }

  if (submitted) {
    return (
      <AuthCard
        eyebrow="Email sent"
        title="Check your email"
        subtitle={`If an account exists for ${email}, we've sent a link to reset your password. It expires in 1 hour.`}
      >
        <p className="text-sm text-slate-500">
          <Link href="/auth/signin" className="font-medium text-primary-700 hover:underline">
            Back to sign in
          </Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      eyebrow="Account recovery"
      title="Reset your password"
      subtitle="Enter the email address linked to your account and we'll send you a reset link."
    >

      {!emailConfigured ? (
        <p role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Password reset emails are not configured on this server yet — contact your administrator.
        </p>
      ) : null}

      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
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

        {turnstileEnabled ? (
          <TurnstileWidget key={widgetKey} onTokenChange={setCfToken} className="min-h-[65px]" />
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
    </AuthCard>
  );
}
