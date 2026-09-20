"use client";

import { Suspense, useState, useTransition, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

function EnterCodeForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get("email") ?? "";
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [isPending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    if (!email) {
      setError("No email address provided. Please go back and try again.");
      return;
    }
    startTransition(async () => {
      try {
        const res = await authClient.signIn.emailOtp({
          email,
          otp: otp.trim(),
        });
        if (res.error) {
          const msg = res.error.message ?? "";
          if (msg.includes("expired") || msg.includes("OTP_EXPIRED")) {
            setError("That code has expired. Please request a new one.");
          } else if (msg.includes("invalid") || msg.includes("INVALID_OTP")) {
            setError("Incorrect code. Please check and try again.");
          } else if (msg.includes("too many") || msg.includes("TOO_MANY_ATTEMPTS")) {
            setError("Too many attempts. Please wait a minute and try again.");
          } else {
            setError(msg || "Could not verify the code. Please try again.");
          }
          return;
        }
        router.push("/onboarding");
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  async function handleResend() {
    setResending(true);
    setError(null);
    try {
      const res = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "sign-in",
      });
      if (res.error) {
        setError(res.error.message ?? "Could not resend code. Please try again.");
      } else {
        setOtp("");
      }
    } catch {
      setError("Could not resend code. Please try again.");
    }
    setResending(false);
  }

  return (
    <AuthCard
      eyebrow="Security verification"
      title="Enter your code"
      subtitle={
        email
          ? `Enter the 6-digit code sent to ${email}.`
          : "Enter the 6-digit code from your email."
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Verification code" htmlFor="otp">
          <Input
            id="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            pattern="[0-9]*"
            required
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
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
          Verify & sign in
        </Button>
      </form>

      <div className="mt-4 flex flex-col gap-2">
        <Button
          variant="secondary"
          onClick={handleResend}
          loading={resending}
          loadingLabel="Resending…"
          fullWidth
        >
          Resend code
        </Button>
      </div>

      <p className="mt-6 text-center text-sm text-slate-500">
        <Link href="/auth/signin" className="font-medium text-primary-700 hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}

export default function EnterCodePage() {
  return (
    <Suspense fallback={<AuthCard title="Enter code">Loading…</AuthCard>}>
      <EnterCodeForm />
    </Suspense>
  );
}
