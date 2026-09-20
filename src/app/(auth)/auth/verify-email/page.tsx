"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/Button";

function VerifyEmailForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get("email") ?? "";
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const sentRef = useRef(false);

  const sendOtp = useCallback(async () => {
    if (!email) {
      setError("No email address provided.");
      return;
    }
    try {
      const res = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "sign-in",
      });
      if (res.error) {
        setError(res.error.message ?? "Could not send verification code. Please try again.");
        return;
      }
      setSent(true);
      setError(null);
    } catch {
      setError("Could not send verification code. Please try again.");
    }
  }, [email]);

  // Auto-send OTP on first mount
  useEffect(() => {
    if (sentRef.current) return;
    sentRef.current = true;
    sendOtp();
  }, [sendOtp]);

  async function handleResend() {
    setResending(true);
    await sendOtp();
    setResending(false);
  }

  return (
    <AuthCard
      eyebrow="Verify your email"
      title="Check your email"
      subtitle={
        email
          ? `We've sent a verification code to ${email}.`
          : "We've sent you a verification code."
      }
    >
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {sent ? (
        <p className="text-sm text-slate-600">
          Enter the 6-digit code we sent to <strong>{email}</strong> to verify your
          account and sign in.
        </p>
      ) : (
        <p className="text-sm text-slate-600">
          Sending verification code…
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3">
        <Button
          onClick={() => router.push(`/auth/enter-code?email=${encodeURIComponent(email)}`)}
          fullWidth
          disabled={!sent}
        >
          Enter code
        </Button>
        <Button
          variant="secondary"
          onClick={handleResend}
          loading={resending}
          loadingLabel="Resending…"
          fullWidth
          disabled={!sent}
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

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<AuthCard title="Verify your email">Loading…</AuthCard>}>
      <VerifyEmailForm />
    </Suspense>
  );
}
