"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { changePassword } from "@/lib/auth-client";
import { validatePasswordComplexity } from "@/lib/password-policy";
import { useToast } from "@/lib/use-toast";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

interface ChangePasswordError {
  code?: string;
  status?: number;
}

function friendlyError(error: ChangePasswordError | null | undefined): string {
  if (!error) return "Couldn't change your password. Please try again.";
  if (error.code === "INVALID_PASSWORD") return "That current password isn't right. Try again.";
  if (error.code === "PASSWORD_TOO_SHORT") return "Password must be at least 12 characters.";
  if (error.code === "PASSWORD_TOO_LONG") return "Password must be at most 128 characters.";
  if (error.code === "CREDENTIAL_ACCOUNT_NOT_FOUND") {
    return "This account doesn't use a password to sign in.";
  }
  if (error.status === 429) return "Too many attempts. Wait a moment and try again.";
  return "Couldn't change your password. Please try again.";
}

export function ChangePasswordDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const firstInputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  // Auto-focus first field on open, restore focus on close
  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement;
    firstInputRef.current?.focus();
    return () => {
      previousFocus.current?.focus();
    };
  }, [open]);

  // Escape key
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Tab trap
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const focusable = panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!currentPassword) {
      setError("Enter your current password.");
      return;
    }
    if (newPassword.length < 12) {
      setError("Password must be at least 12 characters.");
      return;
    }
    if (newPassword.length > 128) {
      setError("Password must be at most 128 characters.");
      return;
    }
    const complexityError = validatePasswordComplexity(newPassword);
    if (complexityError) {
      setError(complexityError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("New password must be different from your current password.");
      return;
    }
    startTransition(async () => {
      const res = await changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      });
      if (res.error) {
        setError(friendlyError(res.error));
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password changed.");
      onClose();
    });
  }

  const titleId = "change-password-dialog-title";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 animate-in fade-in dark:bg-black/60"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl animate-in zoom-in-95 duration-150 dark:border-zinc-800 dark:bg-zinc-900 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="text-base font-semibold text-slate-900 dark:text-zinc-100">
          Change your password
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Enter your current password, then pick a new one.
        </p>

        <form onSubmit={submit} className="mt-5 flex flex-col gap-4" noValidate>
          <Field label="Current password" htmlFor="change-password-current">
            <PasswordInput
              id="change-password-current"
              ref={firstInputRef}
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
            />
          </Field>
          <Field
            label="New password"
            htmlFor="change-password-new"
            hint="At least 12 characters, with 3 of: uppercase, lowercase, numbers, special characters."
          >
            <PasswordInput
              id="change-password-new"
              autoComplete="new-password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••••••"
            />
          </Field>
          <Field label="Confirm new password" htmlFor="change-password-confirm">
            <PasswordInput
              id="change-password-confirm"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••••••"
            />
          </Field>

          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-zinc-400">
            <input
              type="checkbox"
              checked={revokeOtherSessions}
              onChange={(e) => setRevokeOtherSessions(e.target.checked)}
              className="size-4 rounded border-slate-300 accent-primary-700 dark:border-zinc-600"
            />
            Sign out all other devices
          </label>

          {error ? (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-3">
            <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={isPending} loadingLabel="Saving…">
              Update password
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
