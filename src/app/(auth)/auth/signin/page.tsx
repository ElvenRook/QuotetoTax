"use client";

import { Suspense, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { signIn, authClient } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/AuthCard";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

type Step = "password" | "twoFactor";

const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const [step, setStep] = useState<Step>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [cfToken, setCfToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const signedOut = searchParams.get("signedOut") === "1";

  // Arriving from sign-out (`?signedOut=1`): the browser/password manager may
  // silently refill the boxes on load. Clear those values so nobody can just
  // hit Sign in on an unlocked machine — only on this path; normal visits keep
  // password-manager autofill working (sites can't disable it, and shouldn't
  // try — proper autocomplete attributes are the standard). A deliberate
  // click into a field can still offer the saved credential: that's an
  // explicit user action, not a silent autofill.
  useEffect(() => {
    if (!signedOut) return;
    let finished = false;
    const clear = () => {
      const el = emailRef.current;
      if (el && el.value !== "") el.value = "";
      const pw = passwordRef.current;
      if (pw && pw.value !== "") pw.value = "";
    };
    // Autofill can land on load, a frame later, or on re-attempt after the
    // first clear — cover the window, then strip the flag.
    const raf = requestAnimationFrame(clear);
    const timers = [setTimeout(clear, 300), setTimeout(clear, 1000)];
    const done = setTimeout(() => {
      clear();
      finished = true;
      router.replace("/auth/signin");
    }, 1500);
    return () => {
      if (finished) return;
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      clearTimeout(done);
    };
  }, [signedOut, router]);

  // Already signed in (bookmarked /auth/signin, restored tab, or a second
  // login attempt): send the user where they were headed instead of showing
  // the form again. The proxy deliberately keeps /auth/signin reachable for
  // signed-in users, so this redirect has to live at page level.
  useEffect(() => {
    let cancelled = false;
    void authClient
      .getSession()
      .then((res) => {
        if (cancelled) return;
        // ?signedOut=1 is an explicit sign-out — stay on the form so the
        // autofill-clearing effect above can do its job.
        if (res.data?.session && !signedOut) router.replace(next);
      })
      .catch(() => {
        // Session check failed (e.g. DB down) — just show the form.
      });
    return () => {
      cancelled = true;
    };
  }, [next, router, signedOut]);

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (turnstileEnabled && !cfToken) {
      setError("Please complete the security check below.");
      return;
    }
    startTransition(async () => {
      const res = await signIn.email({
        email,
        password,
        // Session-cookie only: closing the browser signs you out. Better Auth
        // defaults this to true (persistent cookie), so it must be explicit.
        rememberMe: false,
        fetchOptions: { body: { cfTurnstileToken: cfToken ?? undefined } },
      });
      if (res.error) {
        // Email not verified — redirect to verification flow
        const code = (res.error as { code?: string }).code;
        const msg = res.error.message ?? "";
        if (code === "EMAIL_NOT_VERIFIED" || msg.toLowerCase().includes("email not verified")) {
          router.push(`/auth/verify-email?email=${encodeURIComponent(email)}`);
          return;
        }
        setError(prettySignInError(res.error));
        setCfToken(null);
        setWidgetKey((k) => k + 1);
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
          <p className="text-center text-xs text-slate-500 dark:text-zinc-400">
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
          <p className="mt-6 text-center text-sm text-slate-500 dark:text-zinc-400">
            <button type="button" onClick={() => setStep("password")} className="font-medium text-primary-700 hover:underline dark:text-primary-400">
              Use a different account
            </button>
          </p>
        </>
      ) : (
        <>
          <GoogleSignInButton next={next} className="mb-5" />
          <div className="mb-5 flex items-center gap-3" aria-hidden>
            <span className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              or continue with email
            </span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <Field label="Email" htmlFor="email">
              <Input
                id="email"
                ref={emailRef}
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
              <PasswordInput
                id="password"
                ref={passwordRef}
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

            {turnstileEnabled ? (
              <TurnstileWidget key={widgetKey} onTokenChange={setCfToken} className="min-h-[65px]" />
            ) : null}

            <Button type="submit" loading={isPending} loadingLabel="Signing in…" fullWidth>
              Sign in
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-slate-500 dark:text-zinc-400">
            <Link href="/auth/forgot-password" className="font-medium text-primary-700 hover:underline dark:text-primary-400">
              Forgot your password?
            </Link>
          </p>

          <p className="mt-4 text-center text-sm text-slate-500 dark:text-zinc-400">
            New here?{" "}
            <Link href="/auth/signup" className="font-medium text-primary-700 hover:underline dark:text-primary-400">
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
  if (error.status === 500 || error.status === 502 || error.status === 503) {
    return "Something went wrong on our end. Please try again shortly.";
  }
  // Credential failures (401/400 with no specific message) — never reveal
  // whether an account exists.
  if (error.status === 401 || (error.status === 400 && !error.message)) {
    return "Incorrect email or password.";
  }
  // Other errors (origin, validation, etc.) — surface the message so the user
  // (or developer) can diagnose instead of guessing the password.
  return error.message || "Unable to sign in.";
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