"use client";

import { useState, useTransition, type FormEvent } from "react";
import { ShieldCheck, ShieldAlert, MonitorSmartphone } from "lucide-react";
import { authClient, revokeOtherSessions } from "@/lib/auth-client";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

type Stage = "idle" | "confirmPassword" | "setup";

interface EnableResult {
  totpURI: string;
  backupCodes: string[];
}

export function secretFromUri(uri: string): string {
  try {
    const u = new URL(uri);
    return u.searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

export function SecuritySettings({ require2fa = false }: { require2fa?: boolean }) {
  const { data: session, isPending } = authClient.useSession();
  const [stage, setStage] = useState<Stage>("idle");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<EnableResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [revokeMessage, setRevokeMessage] = useState<string | null>(null);
  const [isWorking, startTransition] = useTransition();

  const twoFactorEnabled = Boolean(session?.user?.twoFactorEnabled);

  function beginEnable() {
    setError(null);
    setStage("confirmPassword");
  }

  function confirmPassword(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError("Enter your current password to continue.");
      return;
    }
    startTransition(async () => {
      const res = await authClient.twoFactor.enable({ password });
      if (res.error) {
        setError("That password isn't right. Try again.");
        return;
      }
      const data = res.data as unknown as EnableResult;
      setSetup(data);
      setPassword("");
      setStage("setup");
    });
  }

  function verifyCode(e: FormEvent) {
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
      setSetup(null);
      setCode("");
      setStage("idle");
      setMessage("Two-factor authentication is now on.");
    });
  }

  function disable(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError("Enter your current password to disable 2FA.");
      return;
    }
    startTransition(async () => {
      const res = await authClient.twoFactor.disable({ password });
      if (res.error) {
        setError("That password isn't right. Try again.");
        return;
      }
      setPassword("");
      setMessage("Two-factor authentication is now off.");
    });
  }

  function handleRevokeOtherSessions() {
    setRevokeMessage(null);
    startTransition(async () => {
      const res = await revokeOtherSessions();
      if (res.error) {
        setRevokeMessage("Failed to sign out other sessions. Try again.");
        return;
      }
      setRevokeMessage("All other sessions have been signed out.");
    });
  }

  if (isPending) {
    return (
      <Card className="p-6">
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      </Card>
    );
  }

  return (
    <>
    <Card className="p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary-50 text-primary-700 dark:text-primary-400">
          {twoFactorEnabled ? <ShieldCheck className="size-5" aria-hidden /> : <ShieldAlert className="size-5" aria-hidden />}
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Two-factor authentication</h2>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            {twoFactorEnabled ? "Your account is protected by an authenticator app." : "Add an extra layer of security to your sign-in."}
          </p>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>
      ) : null}

      {twoFactorEnabled && stage === "idle" && !require2fa ? (
        <form onSubmit={disable} className="mt-5 flex flex-col gap-4">
          <p className="text-sm text-slate-500 dark:text-zinc-400">Sign-in will ask for a code from your authenticator app.</p>
          <Field label="Current password" htmlFor="2fa-disable-password">
            <PasswordInput
              id="2fa-disable-password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </Field>
          <div>
            <Button type="submit" variant="danger" loading={isWorking} loadingLabel="Turning off…">
              Turn off 2FA
            </Button>
          </div>
        </form>
      ) : null}

      {twoFactorEnabled && stage === "idle" && require2fa ? (
        <div className="mt-5 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-700">
          Two-factor authentication is required for your account and cannot be disabled.
        </div>
      ) : null}

      {!twoFactorEnabled && stage === "idle" ? (
        <div className="mt-5">
          <Button type="button" onClick={beginEnable}>
            Enable 2FA
          </Button>
        </div>
      ) : null}

      {stage === "confirmPassword" ? (
        <form onSubmit={confirmPassword} className="mt-5 flex flex-col gap-4">
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Enter your password to set up an authenticator app.
          </p>
          <Field label="Current password" htmlFor="2fa-password">
            <PasswordInput
              id="2fa-password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={isWorking} loadingLabel="Preparing…">
              Continue
            </Button>
            <Button type="button" variant="secondary" onClick={() => setStage("idle")}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {stage === "setup" && setup ? (
        <div className="mt-5 flex flex-col gap-4">
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Add the account below to your authenticator app, then enter a code to finish.
          </p>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">Manual entry key</p>
            <p className="mt-1 font-mono text-sm break-all text-slate-900">{secretFromUri(setup.totpURI) || setup.totpURI}</p>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-800">Backup codes — save these now</p>
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
              Each code can be used once to sign in if you lose your authenticator app. Store them somewhere safe.
            </p>
            <ul className="mt-3 grid grid-cols-1 gap-1 sm:grid-cols-2">
              {setup.backupCodes.map((bc) => (
                <li key={bc} className="font-mono text-sm text-amber-900">
                  {bc}
                </li>
              ))}
            </ul>
          </div>

          <form onSubmit={verifyCode} className="flex flex-col gap-4">
            <Field label="Verification code" htmlFor="2fa-code" hint="The 6-digit code from your authenticator app.">
              <Input
                id="2fa-code"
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
            <div className="flex flex-wrap gap-3">
              <Button type="submit" loading={isWorking} loadingLabel="Verifying…">
                Verify & enable
              </Button>
              <Button type="button" variant="secondary" onClick={() => setStage("idle")}>
                Cancel
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </Card>

    <Card className="mt-6 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary-50 text-primary-700 dark:text-primary-400">
          <MonitorSmartphone className="size-5" aria-hidden />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Active sessions</h2>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Sign out all other devices where you&apos;re currently signed in.
          </p>
        </div>
      </div>

      {revokeMessage ? (
        <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{revokeMessage}</p>
      ) : null}

      <div className="mt-5">
        <Button type="button" variant="danger" loading={isWorking} loadingLabel="Signing out…" onClick={handleRevokeOtherSessions}>
          Sign out all other devices
        </Button>
      </div>
    </Card>
    </>
  );
}