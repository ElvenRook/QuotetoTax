"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Fingerprint, KeyRound, LifeBuoy, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

type Mode = "totp" | "backup";

const PASSKEY_SUPPORTED = typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined";

/**
 * Second-factor challenge.
 *
 * Two different visitors land here and both must work:
 *  - a password sign-in that returned `twoFactorRedirect` (no session yet — the
 *    challenge rides a short-lived two_factor cookie), and
 *  - a session created by Google/passkey that has not proven a second factor
 *    yet (the server guards redirect those here).
 *
 * Three ways through: authenticator code, a one-time backup code, or a passkey
 * (a passkey assertion proves possession + local user verification, so it is a
 * complete second factor on its own).
 */
export function TwoFactorChallenge({ next = "/dashboard" }: { next?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("totp");
  const [code, setCode] = useState("");
  const [backupCode, setBackupCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [passkeyPending, setPasskeyPending] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    codeRef.current?.focus();
  }, [mode]);

  function finish() {
    // Re-read the session authoritatively (cookie-cache bypass) so every
    // guarded page sees the verified state on the very next request.
    return authClient.getSession({ query: { disableCookieCache: true } }).catch(() => null);
  }

  function verifyTotp(e: FormEvent) {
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
        const errCode = (res.error as { code?: string }).code ?? "";
        if (errCode === "TOTP_NOT_ENABLED") {
          setNeedsSetup(true);
          setError("No authenticator is set up on this account yet.");
          return;
        }
        setError(
          res.error.status === 429
            ? "Too many attempts. Wait a minute and try again."
            : "That code wasn't accepted. Check your authenticator app and try again.",
        );
        setCode("");
        return;
      }
      await finish();
      router.replace(next);
      router.refresh();
    });
  }

  function verifyBackupCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const value = backupCode.trim();
    if (!value) {
      setError("Enter one of the backup codes you saved when you set up two-factor authentication.");
      return;
    }
    startTransition(async () => {
      const res = await authClient.twoFactor.verifyBackupCode({ code: value });
      if (res.error) {
        setError(
          res.error.status === 429
            ? "Too many attempts. Wait a minute and try again."
            : "That backup code wasn't accepted. It may already have been used — try another one.",
        );
        setBackupCode("");
        return;
      }
      await finish();
      router.replace(next);
      router.refresh();
    });
  }

  async function usePasskey() {
    setError(null);
    setPasskeyPending(true);
    try {
      const res = await authClient.signIn.passkey();
      if (res?.error) {
        const errorCode = (res.error as { code?: string }).code;
        setError(
          errorCode === "AUTH_CANCELLED"
            ? "Passkey sign-in was cancelled."
            : "That passkey doesn't work here. Try your authenticator code instead.",
        );
        return;
      }
      await finish();
      router.replace(next);
      router.refresh();
    } catch {
      setError("Passkey sign-in isn't available in this browser. Use your authenticator code instead.");
    } finally {
      setPasskeyPending(false);
    }
  }

  async function signOut() {
    await authClient.signOut().catch(() => null);
    router.replace("/auth/signin?next=" + encodeURIComponent(next));
    router.refresh();
  }

  const errorBox = error ? (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
      {error}
    </p>
  ) : null;

  return (
    <AuthCard
      eyebrow="Security check"
      title={mode === "totp" ? "Two-factor verification" : "Use a backup code"}
      subtitle={
        mode === "totp"
          ? "Enter the 6-digit code from your authenticator app."
          : "Enter one of the single-use backup codes you saved when you set up two-factor authentication."
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <button
            type="button"
            onClick={signOut}
            className="rounded font-medium text-primary-700 hover:underline dark:text-primary-400"
          >
            Use a different account
          </button>
          <span className="inline-flex items-center gap-1">
            <LifeBuoy className="size-3.5" aria-hidden />
            Lost everything? Ask your administrator for an MFA reset.
          </span>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {mode === "totp" ? (
          <form onSubmit={verifyTotp} className="flex flex-col gap-4" noValidate>
            <Field label="Authentication code" htmlFor="mfa-code">
              <Input
                id="mfa-code"
                ref={codeRef}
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
            {needsSetup ? (
              <Link
                href="/auth/setup-2fa"
                className="text-sm font-medium text-primary-700 hover:underline dark:text-primary-400"
              >
                Set up an authenticator app
              </Link>
            ) : null}
            <Button type="submit" loading={isPending} loadingLabel="Verifying…" fullWidth>
              Verify
            </Button>
          </form>
        ) : (
          <form onSubmit={verifyBackupCode} className="flex flex-col gap-4" noValidate>
            <Field label="Backup code" htmlFor="mfa-backup-code" hint="Looks like ABCDE-12345. Each code works once.">
              <Input
                id="mfa-backup-code"
                ref={codeRef}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                required
                value={backupCode}
                onChange={(e) => setBackupCode(e.target.value)}
                placeholder="ABCDE-12345"
                className="font-mono text-center tracking-widest"
              />
            </Field>
            {errorBox}
            <Button type="submit" loading={isPending} loadingLabel="Verifying…" fullWidth>
              Verify
            </Button>
          </form>
        )}

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              setMode(mode === "totp" ? "backup" : "totp");
              setError(null);
              setCode("");
              setBackupCode("");
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-primary-700 hover:bg-primary-50 dark:text-primary-400 dark:hover:bg-zinc-800"
          >
            <KeyRound className="size-4" aria-hidden />
            {mode === "totp" ? "Use a backup code" : "Use your authenticator app"}
          </button>

          {PASSKEY_SUPPORTED ? (
            <Button
              type="button"
              variant="secondary"
              fullWidth
              loading={passkeyPending}
              loadingLabel="Waiting for your passkey…"
              onClick={usePasskey}
              icon={<Fingerprint className="size-4" aria-hidden />}
            >
              Use a passkey
            </Button>
          ) : null}
        </div>

        <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-zinc-800/60 dark:text-zinc-400">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden />
          Two-factor authentication is required on every account and cannot be turned off.
        </p>
      </div>
    </AuthCard>
  );
}
