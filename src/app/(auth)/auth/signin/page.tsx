"use client";

import { Suspense, useState, useTransition, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { signIn, authClient } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

type Step = "password" | "twoFactor";

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const [step, setStep] = useState<Step>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await signIn.email({ email, password });
      if (res.error) {
        setError(prettySignInError(res.error));
        return;
      }
      // The two-factor plugin overrides the sign-in response shape at runtime.
      const data = res.data as { twoFactorRedirect?: boolean };
      if (data.twoFactorRedirect) {
        setStep("twoFactor");
        return;
      }
      router.push(next);
      router.refresh();
    });
  }

  function submitCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    startTransition(async () => {
      const res = await authClient.twoFactor.verifyTotp({ code: code.trim() });
      if (res.error) {
        setError("That code wasn't accepted. Check your authenticator app and try again.");
        return;
      }
      router.push(next);
      router.refresh();
    });
  }

  return (
    <AuthCard
      eyebrow={step === "twoFactor" ? "Security check" : "Welcome back"}
      title={step === "twoFactor" ? "Two-factor verification" : "Sign in"}
      subtitle={
        step === "twoFactor"
          ? "Enter the 6-digit code from your authenticator app."
          : "Sign in to create quotations for your business."
      }
      footer={
        step === "twoFactor" ? undefined : (
          <p className="text-center text-xs text-slate-400">
            Protected with two-factor authentication · Your data stays yours
          </p>
        )
      }
    >
      {step === "twoFactor" ? (
        <>
          <form onSubmit={submitCode} className="flex flex-col gap-4" noValidate>
            <Field label="Authentication code" htmlFor="code">
              <Input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="[0-9]*"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="font-mono text-center tracking-widest"
              />
            </Field>
            {error ? (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            ) : null}
            <Button type="submit" loading={isPending} loadingLabel="Verifying…" fullWidth>
              Verify
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-slate-500">
            <button type="button" onClick={() => setStep("password")} className="font-medium text-primary-700 hover:underline">
              Use a different account
            </button>
          </p>
        </>
      ) : (
        <>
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
            <Field label="Password" htmlFor="password">
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </Field>

            {error ? (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            ) : null}

            <Button type="submit" loading={isPending} loadingLabel="Signing in…" fullWidth>
              Sign in
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-slate-500">
            <Link href="/auth/forgot-password" className="font-medium text-primary-700 hover:underline">
              Forgot your password?
            </Link>
          </p>

          <p className="mt-4 text-center text-sm text-slate-500">
            New here?{" "}
            <Link href="/auth/signup" className="font-medium text-primary-700 hover:underline">
              Create an account
            </Link>
          </p>
        </>
      )}
    </AuthCard>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={<AuthCard title="Sign in">Loading…</AuthCard>}>
      <SignInForm />
    </Suspense>
  );
}

function prettySignInError(error: { message?: string; code?: string; status?: number } | null) {
  if (!error) return "Unable to sign in.";
  if (error.status === 429) return "Too many attempts. Please wait a minute and try again.";
  // Generic on every credential failure — never reveal whether an account exists.
  return "Incorrect email or password.";
}

// Only allow same-site relative paths as post-sign-in destinations, so a crafted
// `?next=` value can't open-redirect (e.g. to a phishing site) after authentication.
function safeNext(value: string | null): string {
  if (!value) return "/dashboard";
  if (!value.startsWith("/")) return "/dashboard";
  if (value.startsWith("//")) return "/dashboard";
  if (value.startsWith("/\\")) return "/dashboard";
  return value;
}