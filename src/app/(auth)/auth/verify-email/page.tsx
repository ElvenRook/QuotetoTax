"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AuthCard } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/Button";

function VerifyEmailForm() {
  const searchParams = useSearchParams();
  const email = searchParams.get("email") ?? "";
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  async function handleResend() {
    if (!email) {
      setError("No email address provided.");
      return;
    }
    setResending(true);
    setError(null);
    try {
      await fetch("/api/auth/send-verification-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, callbackURL: "/dashboard" }),
      });
      setSent(true);
    } catch {
      setError("Could not resend verification email. Please try again.");
    }
    setResending(false);
  }

  return (
    <AuthCard
      eyebrow="Verify your email"
      title="Check your inbox"
      subtitle={
        email
          ? `We've sent a verification link to ${email}.`
          : "We've sent you a verification link."
      }
    >
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <p className="text-sm text-slate-600">
        Click the link in the email to verify your address and sign in.
        The link expires in 1 hour.
      </p>

      <div className="mt-6 flex flex-col gap-3">
        <Button
          onClick={handleResend}
          loading={resending}
          loadingLabel="Resending…"
          fullWidth
        >
          {sent ? "Verification link resent" : "Resend verification email"}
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
