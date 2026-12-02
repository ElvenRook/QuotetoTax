"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import {
  Check,
  Copy,
  Download,
  Fingerprint,
  KeyRound,
  Loader2,
  MonitorSmartphone,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Usb,
} from "lucide-react";
import { authClient, revokeOtherSessions } from "@/lib/auth-client";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { usePrompt } from "@/components/ui/PromptDialog";

interface PasskeyRecord {
  id: string;
  name?: string | null;
  createdAt: string;
  deviceType?: string;
  backedUp?: boolean;
  transports?: string;
  aaguid?: string;
}

/** The base32 secret inside an otpauth:// URI, for authenticators that can't scan. */
export function secretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

function describePasskey(passkey: PasskeyRecord): string {
  const bits: string[] = [];
  if (passkey.backedUp) bits.push("Synced across your devices");
  else if (passkey.deviceType === "singleDevice") bits.push("This device only");
  const transports = (passkey.transports ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (transports.includes("usb")) bits.push("USB security key");
  else if (transports.includes("nfc")) bits.push("NFC security key");
  else if (transports.includes("hybrid")) bits.push("Phone or tablet");
  else if (transports.includes("internal")) bits.push("Device biometrics");
  return bits.join(" · ");
}

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Account security: mandatory MFA, passkeys and sessions.
 *
 * There is deliberately no "turn off" control. Two-factor authentication is a
 * property of the account, not a setting: losing the authenticator app is
 * handled by backup codes or a support-run reset (`npm run auth:reset-mfa`),
 * never by a bypass. A passkey is an additional primary credential, and using
 * one counts as the second factor because the authenticator performs local
 * user verification.
 */
export function SecuritySettings() {
  const { data: session, isPending } = authClient.useSession();
  const confirm = useConfirm();
  const prompt = usePrompt();
  const [isWorking, startTransition] = useTransition();

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [revokeMessage, setRevokeMessage] = useState<string | null>(null);

  // Backup-code regeneration
  const [regenerateStage, setRegenerateStage] = useState<"idle" | "password" | "codes">("idle");
  const [password, setPassword] = useState("");
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);

  // Passkeys
  const [passkeys, setPasskeys] = useState<PasskeyRecord[] | null>(null);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [addingPasskey, setAddingPasskey] = useState(false);
  const [busyPasskeyId, setBusyPasskeyId] = useState<string | null>(null);
  const passkeyHeadingRef = useRef<HTMLHeadingElement>(null);

  const twoFactorEnabled = Boolean(session?.user?.twoFactorEnabled);

  const loadPasskeys = useCallback(async () => {
    const res = await authClient.$fetch<PasskeyRecord[]>("/passkey/list-user-passkeys", {
      method: "GET",
    });
    if (res.error) {
      setPasskeyError("Couldn't load your passkeys. Refresh the page and try again.");
      setPasskeys([]);
      return;
    }
    setPasskeys(Array.isArray(res.data) ? res.data : []);
  }, []);

  // Initial load runs as a promise chain rather than a synchronous call inside
  // the effect so no state is set during the effect body.
  useEffect(() => {
    let cancelled = false;
    authClient
      .$fetch<PasskeyRecord[]>("/passkey/list-user-passkeys", { method: "GET" })
      .then((res) => {
        if (cancelled) return;
        if (res.error) {
          setPasskeyError("Couldn't load your passkeys. Refresh the page and try again.");
          setPasskeys([]);
          return;
        }
        setPasskeys(Array.isArray(res.data) ? res.data : []);
      })
      .catch(() => {
        if (cancelled) return;
        setPasskeyError("Couldn't load your passkeys. Refresh the page and try again.");
        setPasskeys([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function announce(text: string) {
    setError(null);
    setMessage(text);
  }

  function fail(text: string) {
    setMessage(null);
    setError(text);
  }

  /* ---------------------------------------------------------------- backup */

  function beginRegenerate() {
    setError(null);
    setMessage(null);
    setPassword("");
    setRegenerateStage("password");
  }

  function submitRegenerate(e: FormEvent) {
    e.preventDefault();
    if (!password) {
      fail("Enter your current password to continue.");
      return;
    }
    startTransition(async () => {
      const res = await authClient.twoFactor.generateBackupCodes({ password });
      if (res.error) {
        const code = (res.error as { code?: string }).code ?? "";
        if (code === "INVALID_PASSWORD" || res.error.status === 401) {
          fail("That password isn't right. Try again.");
          return;
        }
        fail(res.error.message || "We couldn't generate new backup codes. Please try again.");
        return;
      }
      const codes = (res.data as { backupCodes?: string[] } | null)?.backupCodes ?? [];
      setPassword("");
      setNewCodes(codes);
      setRegenerateStage("codes");
    });
  }

  async function copyCodes() {
    if (!newCodes) return;
    try {
      await navigator.clipboard.writeText(newCodes.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      fail("Couldn't copy to the clipboard. Select the codes and copy them manually.");
    }
  }

  function downloadCodes() {
    if (!newCodes) return;
    const body = [
      "QuotetoTax backup codes",
      session?.user?.email ? `Account: ${session.user.email}` : "",
      "",
      "Each code can be used once instead of an authenticator code.",
      "Store this file somewhere safe and offline.",
      "",
      ...newCodes,
      "",
    ]
      .filter((line) => line !== "")
      .join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "quotetotax-backup-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  function finishRegenerate() {
    setNewCodes(null);
    setRegenerateStage("idle");
    announce("New backup codes created. Your old codes no longer work.");
  }

  /* --------------------------------------------------------------- passkeys */

  async function addPasskey() {
    setPasskeyError(null);
    setMessage(null);
    const name = await prompt({
      title: "Add a passkey",
      message:
        "Give this passkey a name so you can tell it apart later — for example “iPhone” or “YubiKey”. Your device will then ask you to confirm.",
      inputLabel: "Passkey name",
      placeholder: "iPhone",
      confirmLabel: "Continue",
    });
    if (name === null) return;
    setAddingPasskey(true);
    try {
      const res = await authClient.passkey.addPasskey({ name: name.trim() || undefined });
      if (res.error) {
        const code = (res.error as { code?: string }).code ?? "";
        if (code === "ERROR_CEREMONY_ABORTED" || code === "REGISTRATION_CANCELLED") {
          setPasskeyError("Passkey setup was cancelled.");
        } else if (code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
          setPasskeyError("That authenticator is already registered on your account.");
        } else {
          setPasskeyError(res.error.message || "We couldn't add that passkey. Please try again.");
        }
        return;
      }
      await loadPasskeys();
      announce("Passkey added. You can now use it to sign in.");
      passkeyHeadingRef.current?.focus();
    } catch {
      setPasskeyError("Passkeys aren't available in this browser. Try a different browser or device.");
    } finally {
      setAddingPasskey(false);
    }
  }

  async function renamePasskey(passkey: PasskeyRecord) {
    setPasskeyError(null);
    const name = await prompt({
      title: "Rename passkey",
      message: "Choose a name you'll recognise in the list.",
      inputLabel: "Passkey name",
      initialValue: passkey.name ?? "",
      placeholder: "YubiKey",
      confirmLabel: "Save",
    });
    if (name === null) return;
    setBusyPasskeyId(passkey.id);
    try {
      const res = await authClient.$fetch("/passkey/update-passkey", {
        method: "POST",
        body: { id: passkey.id, name: name.trim() || "Passkey" },
      });
      if (res.error) {
        setPasskeyError(res.error.message || "We couldn't rename that passkey.");
        return;
      }
      await loadPasskeys();
      announce("Passkey renamed.");
    } finally {
      setBusyPasskeyId(null);
    }
  }

  async function removePasskey(passkey: PasskeyRecord) {
    setPasskeyError(null);
    const label = passkey.name?.trim() || "this passkey";
    const ok = await confirm({
      title: `Remove ${label}?`,
      message:
        "You won't be able to sign in with this passkey again. Your authenticator app and backup codes still work.",
      confirmLabel: "Remove passkey",
      variant: "danger",
    });
    if (!ok) return;
    setBusyPasskeyId(passkey.id);
    try {
      const res = await authClient.$fetch("/passkey/delete-passkey", {
        method: "POST",
        body: { id: passkey.id },
      });
      if (res.error) {
        setPasskeyError(res.error.message || "We couldn't remove that passkey.");
        return;
      }
      await loadPasskeys();
      announce("Passkey removed.");
    } finally {
      setBusyPasskeyId(null);
    }
  }

  /* --------------------------------------------------------------- sessions */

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

  const alert = error ? (
    <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
      {error}
    </p>
  ) : null;

  const notice = message ? (
    <p role="status" className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950/40 dark:text-green-300">
      {message}
    </p>
  ) : null;

  return (
    <>
      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400">
            <ShieldCheck className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              Two-factor authentication
            </h2>
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              {twoFactorEnabled
                ? "Always on. You enter a code from your authenticator app, or use a passkey, every time you sign in."
                : "Always on. Finish setting up your authenticator app to continue."}
            </p>
          </div>
        </div>

        {alert}
        {notice}

        {twoFactorEnabled ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-zinc-800/60 dark:text-zinc-300">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden />
            <p>
              Required for every account and cannot be turned off. If you lose your authenticator app, use a backup
              code — or ask your administrator for a reset.
            </p>
          </div>
        ) : null}

        {twoFactorEnabled && regenerateStage === "idle" ? (
          <div className="mt-5">
            <Button type="button" variant="secondary" onClick={beginRegenerate} icon={<KeyRound className="size-4" aria-hidden />}>
              Generate new backup codes
            </Button>
          </div>
        ) : null}

        {regenerateStage === "password" ? (
          <form onSubmit={submitRegenerate} className="mt-5 flex flex-col gap-4">
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              Your existing backup codes stop working as soon as the new ones are created. Enter your password to
              continue.
            </p>
            <Field label="Current password" htmlFor="backup-codes-password">
              <PasswordInput
                id="backup-codes-password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder=""
              />
            </Field>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" loading={isWorking} loadingLabel="Generating…">
                Generate codes
              </Button>
              <Button type="button" variant="secondary" onClick={() => setRegenerateStage("idle")}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}

        {regenerateStage === "codes" && newCodes ? (
          <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                New backup codes — save these now
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={copyCodes}
                  icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                >
                  {copied ? "Copied" : "Copy"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={downloadCodes}
                  icon={<Download className="size-4" aria-hidden />}
                >
                  Download
                </Button>
              </div>
            </div>
            <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
              Each code signs you in once. Your previous codes no longer work.
            </p>
            <ul className="mt-3 grid grid-cols-2 gap-1 sm:grid-cols-3">
              {newCodes.map((bc) => (
                <li key={bc} className="font-mono text-sm text-amber-900 dark:text-amber-200">
                  {bc}
                </li>
              ))}
            </ul>
            <div className="mt-4">
              <Button type="button" onClick={finishRegenerate}>
                I&apos;ve saved my codes
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <Card className="mt-6 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400">
            <Fingerprint className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 ref={passkeyHeadingRef} tabIndex={-1} className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              Passkeys
            </h2>
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              Sign in with your phone, laptop or a hardware security key — no password, and no code to type.
            </p>
          </div>
        </div>

        {passkeyError ? (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {passkeyError}
          </p>
        ) : null}

        {passkeys === null ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-500 dark:text-zinc-400" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading your passkeys…
          </div>
        ) : passkeys.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-zinc-400">
            No passkeys yet. Add your phone, laptop or a USB/NFC security key.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col divide-y divide-slate-200 dark:divide-zinc-700">
            {passkeys.map((passkey) => {
              const label = passkey.name?.trim() || "Passkey";
              const description = describePasskey(passkey);
              const added = formatDate(passkey.createdAt);
              return (
                <li key={passkey.id} className="flex min-w-0 items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{label}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {[description, added ? `Added ${added}` : ""].filter(Boolean).join(" · ") || "Registered passkey"}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Rename ${label}`}
                      disabled={busyPasskeyId === passkey.id}
                      onClick={() => renamePasskey(passkey)}
                      icon={<Pencil className="size-4" aria-hidden />}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove ${label}`}
                      loading={busyPasskeyId === passkey.id}
                      onClick={() => removePasskey(passkey)}
                      icon={<Trash2 className="size-4" aria-hidden />}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            loading={addingPasskey}
            loadingLabel="Waiting for your device…"
            onClick={addPasskey}
            icon={<Plus className="size-4" aria-hidden />}
          >
            Add a passkey
          </Button>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
            <Usb className="size-3.5" aria-hidden />
            Phones, laptops, USB and NFC keys
          </span>
        </div>
      </Card>

      <Card className="mt-6 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400">
            <MonitorSmartphone className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Active sessions</h2>
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              Sign out all other devices where you&apos;re currently signed in.
            </p>
          </div>
        </div>

        {revokeMessage ? (
          <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950/40 dark:text-green-300">
            {revokeMessage}
          </p>
        ) : null}

        <div className="mt-5">
          <Button
            type="button"
            variant="danger"
            loading={isWorking}
            loadingLabel="Signing out…"
            onClick={handleRevokeOtherSessions}
          >
            Sign out all other devices
          </Button>
        </div>
      </Card>
    </>
  );
}
