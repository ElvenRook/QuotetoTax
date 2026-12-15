"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { Copy, Check, KeyRound } from "lucide-react";
import { requestPasswordReset } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/AuthCard";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

/**
 * Desktop installs have no mail server, so an emailed reset link can never
 * arrive. Instead of a form that silently does nothing, point the user at the
 * launcher command that resets the password on this computer.
 */
function LocalRecoveryCard() {
  const [copied, setCopied] = useState<"windows" | "macos" | null>(null);

  const commands = {
    windows: "runtime\\node\\node.exe launcher\\main.mjs reset-password --email you@example.com",
    macos: "./runtime/node/bin/node launcher/main.mjs reset-password --email you@example.com",
  } as const;

  async function copy(platform: keyof typeof commands) {
    try {
      await navigator.clipboard.writeText(commands[platform]);
      setCopied(platform);
    } catch {
      setCopied(null);
    }
  }

  return (
    <AuthCard
      eyebrow="Account recovery"
      title="Reset your password on this computer"
      subtitle="This copy of QuotetoTax sends no email, so passwords are reset locally with the launcher."
    >
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-zinc-700 dark:bg-zinc-900">
        <p className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-zinc-100">
          <KeyRound className="size-4 text-primary-700 dark:text-primary-400" aria-hidden />
          How to reset
        </p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700 dark:text-zinc-300">
          <li>Open a terminal in the QuotetoTax program folder.</li>
          <li>Run the command for your computer, replacing the example email with yours.</li>
          <li>Enter a new password of at least 12 characters when prompted.</li>
        </ol>
        <div className="mt-3 space-y-2">
          {(["windows", "macos"] as const).map((platform) => (
            <div key={platform} className="flex items-start gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto whitespace-pre rounded-md bg-white px-2 py-1.5 text-xs text-slate-800 ring-1 ring-slate-200 dark:bg-zinc-950 dark:text-zinc-200 dark:ring-zinc-700">
                {commands[platform]}
              </code>
              <button
                type="button"
                onClick={() => copy(platform)}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-600 ring-1 ring-slate-300 hover:bg-white dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800"
                aria-label={`Copy ${platform === "windows" ? "Windows" : "macOS"} reset command`}
              >
                {copied === platform ? (
                  <Check className="size-4 text-green-600" aria-hidden />
                ) : (
                  <Copy className="size-4" aria-hidden />
                )}
              </button>
            </div>
          ))}
        </div>
        <p aria-live="polite" className="mt-2 text-xs text-text-muted">
          {copied ? "Command copied." : "Windows and macOS commands are shown above."}
        </p>
      </div>

      <p className="mt-4 text-sm text-slate-600 dark:text-zinc-400">
        Also lost the authenticator app? Add <code className="font-mono text-xs">--reset-mfa</code> to the command,
        then set up two-factor authentication again at the next sign-in.
      </p>

      <p className="mt-6 text-center text-sm text-slate-500">
        <Link href="/auth/signin" className="font-medium text-primary-700 hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}

export default function ForgotPasswordForm({
  emailConfigured,
  installerManaged,
}: {
  emailConfigured: boolean;
  installerManaged: boolean;
}) {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [cfToken, setCfToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (installerManaged) return <LocalRecoveryCard />;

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
        // Generic message on every path - never reveal whether the account exists.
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
          Password reset emails are not configured on this server yet - contact your administrator.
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

        <Button type="submit" loading={isPending} loadingLabel="Sending link." fullWidth>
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
