"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AuthCard } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/Button";

export default function VerifyEmailForm({ emailConfigured }: { emailConfigured: boolean }) {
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
    // The endpoint can't send when no transport is configured — fail with a
    // clear message instead of faking success.
    if (!emailConfigured) {
      setError("Verification emails are not configured on this server yet — contact your administrator.");
      return;
    }
    setResending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/send-verification-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, callbackURL: "/dashboard" }),
      });
      if (!res.ok) {
        setError(await resendErrorMessage(res));
        return;
      }
      setSent(true);
    } catch {
      setError("Could not resend verification email. Please try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthCard
      eyebrow="Verify your email"
      title="Check your inbox"
      subtitle={
        email
          ? `We'll email ${email} next steps if it needs verification or account help.`
          : "We'll email next steps if this address needs verification or account help."
      }
    >
      {!emailConfigured ? (
        <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Verification emails are not configured on this server yet — links can&apos;t be
          sent. Contact your administrator.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <p className="text-sm text-slate-600">
        Check your inbox and spam folder. New addresses get a verification link
        (expires in 1 hour); existing accounts get sign-in help.
      </p>

      <div className="mt-6 flex flex-col gap-3">
        <Button
          onClick={handleResend}
          loading={resending}
          loadingLabel="Resending…"
          fullWidth
        >
          {sent ? "Verification email requested" : "Resend verification email"}
        </Button>
        {sent ? (
          <p role="status" className="text-sm text-slate-600">
            If {email || "that address"} still needs a verification link, it&apos;s on
            its way — allow a minute, then check your inbox and spam folder.
          </p>
        ) : null}
      </div>

      <p className="mt-6 text-center text-sm text-slate-500">
        <Link href="/auth/signin" className="font-medium text-primary-700 hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}

/** Map a non-2xx resend response to an actionable message. */
async function resendErrorMessage(res: Response): Promise<string> {
  if (res.status === 429) {
    return "Too many attempts. Please wait a minute and try again.";
  }
  const body = (await res.json().catch(() => null)) as
    | { message?: string; code?: string; error?: unknown }
    | null;
  if (body?.code === "EMAIL_ALREADY_VERIFIED") {
    return "This email is already verified — you can sign in.";
  }
  const detail =
    typeof body?.message === "string" && body.message
      ? body.message
      : typeof body?.error === "string" && body.error
        ? body.error
        : null;
  if (res.status >= 500) {
    return detail
      ? `Could not send the verification email: ${detail}`
      : "Could not send the verification email. Please try again, or contact your administrator.";
  }
  return detail || "Could not resend verification email. Please try again.";
}
