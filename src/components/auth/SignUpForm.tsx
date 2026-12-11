"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signUp } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/AuthCard";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { validatePasswordComplexity } from "@/lib/password-policy";

const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

export default function SignUpForm({
  emailConfigured,
  emailVerificationRequired,
}: {
  emailConfigured: boolean;
  emailVerificationRequired: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [cfToken, setCfToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // Hosted deployments gate sign-up on a working verification transport;
  // installer-managed desktop installs have no mail server and skip the step.
  const verificationUnavailable = emailVerificationRequired && !emailConfigured;

  function validate(): string | null {
    if (!name.trim()) return "Please enter your name.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "Please enter a valid email address.";
    if (password.length < 12) return "Password must be at least 12 characters.";
    if (password !== confirm) return "Passwords do not match.";
    return validatePasswordComplexity(password);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    // Honeypot: real users never see this field; bots fill it. Drop silently.
    if (honeypot) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    // Sign-up requires a working verification email (requireEmailVerification):
    // without one the account would be created but permanently unverifiable.
    // Fail loudly here instead of claiming success and showing "check your
    // inbox" when no send ever happened.
    if (verificationUnavailable) {
      setError("Account emails are not configured on this server yet — contact your administrator to enable sign-up.");
      return;
    }
    if (turnstileEnabled && !cfToken) {
      setError("Please complete the security check below.");
      return;
    }
    startTransition(async () => {
      const res = await signUp.email({
        name: name.trim(),
        email,
        password,
        fetchOptions: { body: { cfTurnstileToken: cfToken ?? undefined, callbackURL: "/dashboard" } },
      });
      if (res.error) {
        setError(prettySignUpError(res.error));
        setCfToken(null);
        setWidgetKey((k) => k + 1);
        return;
      }
      // Desktop installs are auto-signed-in and verified, so there is no inbox
      // to check; the MFA guard sends them to enrolment from /dashboard.
      if (emailVerificationRequired) {
        router.push(`/auth/verify-email?email=${encodeURIComponent(email)}`);
      } else {
        router.push("/dashboard");
      }
      router.refresh();
    });
  }

  return (
    <AuthCard
      eyebrow="Get started"
      title="Create your account"
      subtitle="Set up your account, then add your business details."
    >
      {verificationUnavailable ? (
        <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Email verification is not configured on this server yet — new accounts can&apos;t be
          verified, so sign-up is disabled. Contact your administrator.
        </p>
      ) : null}

      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {/* Honeypot field — hidden from real users, present for bots. */}
        <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
          <Field label="Company website" htmlFor="website">
            <Input id="website" type="url" autoComplete="off" tabIndex={-1} value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
          </Field>
        </div>
        <Field label="Your name" htmlFor="name">
          <Input id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 12 characters.">
          <PasswordInput id="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <PasswordInput id="confirm" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••" />
        </Field>

        {error ? (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        {turnstileEnabled ? (
          <TurnstileWidget key={widgetKey} onTokenChange={setCfToken} className="min-h-[65px]" />
        ) : null}

        <Button type="submit" loading={isPending} loadingLabel="Creating account…" fullWidth>
          Create account
        </Button>

        <p className="text-center text-xs text-slate-500 dark:text-zinc-400">
          By creating an account you agree to our{" "}
          <Link href="/terms" className="font-medium text-primary-700 hover:underline dark:text-primary-400">
            Terms &amp; Conditions
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="font-medium text-primary-700 hover:underline dark:text-primary-400">
            Privacy Policy
          </Link>
          .
        </p>
      </form>

      <p className="mt-6 text-center text-sm text-slate-500">
        Already registered?{" "}
        <Link href="/auth/signin" className="font-medium text-primary-700 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}

function prettySignUpError(error: { message?: string; code?: string; status?: number } | null) {
  if (!error) return "Unable to create your account.";
  if (error.status === 429) return "Too many attempts. Please wait a minute and try again.";
  // Anti-enumeration: never reveal whether an address is already registered,
  // even if a future config surfaces Better Auth's USER_ALREADY_EXISTS 422.
  if (error.code?.includes("USER_ALREADY_EXISTS")) return "Unable to create your account.";
  if (error.message) return error.message;
  return "Unable to create your account.";
}
