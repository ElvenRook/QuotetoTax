"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Download, KeyRound, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

interface Enrolment {
  totpURI: string;
  backupCodes: string[];
}

/** The base32 secret inside an otpauth:// URI, for authenticators that can't scan. */
export function secretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

/** "otpauth://totp/QuotetoTax:me@x.com?..." → "me@x.com" (display only). */
function accountFromUri(uri: string): string {
  try {
    const path = new URL(uri).pathname.replace(/^\/+/, "");
    const [, account] = path.split(":");
    return account || path;
  } catch {
    return "";
  }
}

/**
 * Mandatory TOTP enrolment, step 1 of every new account's first sign-in.
 *
 * Two-phase because the API needs to know whether a password exists:
 * Better Auth only skips the password prompt for accounts with no credential
 * row (Google-only). Rather than ask every user for a password they may not
 * have, we try without one and reveal the field only if the server says it
 * needs it (`INVALID_PASSWORD`). That keeps the Google path to one click.
 */
export function SetupTwoFactor({ next = "/dashboard" }: { next?: string }) {
  const router = useRouter();
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState("");
  const [savedCodes, setSavedCodes] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function begin(pw?: string) {
    setError(null);
    startTransition(async () => {
      const res = await authClient.twoFactor.enable(pw ? { password: pw } : {});
      if (res.error) {
        const errorCode = (res.error as { code?: string }).code;
        if (errorCode === "INVALID_PASSWORD" || /password/i.test(res.error.message ?? "")) {
          setNeedsPassword(true);
          setError(pw ? "That password isn't right. Try again." : null);
          return;
        }
        setError(res.error.message || "We couldn't start two-factor setup. Please try again.");
        return;
      }
      const data = res.data as unknown as Enrolment;
      setPassword("");
      setEnrolment({ totpURI: data.totpURI, backupCodes: data.backupCodes });
    });
  }

  function submitPassword(e: FormEvent) {
    e.preventDefault();
    if (!password) {
      setError("Enter your current password to continue.");
      return;
    }
    begin(password);
  }

  function verify(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const value = code.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(value)) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    startTransition(async () => {
      const res = await authClient.twoFactor.verifyTotp({ code: value });
      if (res.error) {
        setError("That code wasn't accepted. Check your authenticator app and try again.");
        return;
      }
      // Force an authoritative session read so the guarded pages see
      // mfaVerified immediately instead of waiting for the 60s cookie cache.
      await authClient.getSession({ query: { disableCookieCache: true } }).catch(() => null);
      router.replace(next);
      router.refresh();
    });
  }

  async function copyCodes() {
    if (!enrolment) return;
    try {
      await navigator.clipboard.writeText(enrolment.backupCodes.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy to the clipboard. Select the codes and copy them manually.");
    }
  }

  function downloadCodes() {
    if (!enrolment) return;
    const body = [
      "QuotetoTax backup codes",
      `Account: ${accountFromUri(enrolment.totpURI)}`,
      "",
      "Each code can be used once instead of an authenticator code.",
      "Store this file somewhere safe and offline.",
      "",
      ...enrolment.backupCodes,
      "",
    ].join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "quotetotax-backup-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  const errorBox = error ? (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
      {error}
    </p>
  ) : null;

  if (!enrolment) {
    return (
      <AuthCard
        eyebrow="Step 1 of 2"
        title="Set up two-factor authentication"
        subtitle="Two-factor authentication is required on every QuotetoTax account. You'll need an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy…)."
        footer={
          <p className="text-center text-xs text-slate-500 dark:text-zinc-400">
            Your data stays yours — codes are generated on your device and never leave it.
          </p>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden />
            <p>
              Install an authenticator app on your phone first. You&apos;ll scan a QR code on the next step and
              keep the backup codes somewhere safe.
            </p>
          </div>

          {errorBox}

          {needsPassword ? (
            <form onSubmit={submitPassword} className="flex flex-col gap-4">
              <Field label="Current password" htmlFor="setup-2fa-password">
                <PasswordInput
                  id="setup-2fa-password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </Field>
              <Button type="submit" loading={isPending} loadingLabel="Preparing…" fullWidth>
                Continue
              </Button>
            </form>
          ) : (
            <Button type="button" loading={isPending} loadingLabel="Preparing…" fullWidth onClick={() => begin()}>
              Continue
            </Button>
          )}
        </div>
      </AuthCard>
    );
  }

  const secret = secretFromUri(enrolment.totpURI);
  const account = accountFromUri(enrolment.totpURI);

  return (
    <AuthCard
      eyebrow="Step 2 of 2"
      title="Scan and save your codes"
      subtitle="Scan the QR code with your authenticator app, then enter the 6-digit code it shows. Save your backup codes before you continue."
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col items-center gap-3">
          <div
            role="img"
            aria-label={`QR code to add ${account || "your account"} to an authenticator app`}
            className="rounded-xl bg-white p-3 ring-1 ring-slate-200"
          >
            <QRCodeSVG value={enrolment.totpURI} size={176} level="M" bgColor="#ffffff" fgColor="#0f172a" />
          </div>
          <div className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/60">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
              Can&apos;t scan? Enter this key manually
            </p>
            <p className="mt-1 font-mono text-sm break-all text-slate-900 dark:text-zinc-100">
              {secret || enrolment.totpURI}
            </p>
            {account ? <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Account: {account}</p> : null}
          </div>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              Backup codes — save these now
            </p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={copyCodes} icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}>
                {copied ? "Copied" : "Copy"}
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={downloadCodes} icon={<Download className="size-4" aria-hidden />}>
                Download
              </Button>
            </div>
          </div>
          <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
            Each code signs you in once if you lose your authenticator app. Store them somewhere safe and offline.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-1 sm:grid-cols-3">
            {enrolment.backupCodes.map((bc) => (
              <li key={bc} className="font-mono text-sm text-amber-900 dark:text-amber-200">
                {bc}
              </li>
            ))}
          </ul>
          <label className="mt-3 flex items-start gap-2 text-sm font-medium text-amber-900 dark:text-amber-200">
            <input
              type="checkbox"
              className="mt-0.5 size-4 rounded border-amber-400"
              checked={savedCodes}
              onChange={(e) => setSavedCodes(e.target.checked)}
            />
            I&apos;ve saved my backup codes somewhere safe
          </label>
        </div>

        <form onSubmit={verify} className="flex flex-col gap-4" noValidate>
          <Field label="Verification code" htmlFor="setup-2fa-code" hint="The 6-digit code from your authenticator app.">
            <Input
              id="setup-2fa-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              pattern="[0-9]*"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className="font-mono text-center text-lg tracking-widest"
            />
          </Field>
          {errorBox}
          <Button
            type="submit"
            loading={isPending}
            loadingLabel="Verifying…"
            fullWidth
            disabled={!savedCodes}
            icon={<ShieldCheck className="size-4" aria-hidden />}
          >
            Verify and finish
          </Button>
          {!savedCodes ? (
            <p className="text-center text-xs text-slate-500 dark:text-zinc-400">
              Confirm you&apos;ve saved the backup codes to finish.
            </p>
          ) : null}
        </form>
      </div>
    </AuthCard>
  );
}
