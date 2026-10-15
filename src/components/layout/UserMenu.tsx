"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, KeyRound, LogOut } from "lucide-react";
import { authClient, signOut } from "@/lib/auth-client";
import { cn } from "@/lib/cn";
import { hardNavigate } from "@/lib/navigation";
import { useDropdownKeys } from "@/components/ui/use-dropdown-keys";
import { ChangePasswordDialog } from "@/components/layout/ChangePasswordDialog";

function initialsOf(name: string, email: string): string {
  const trimmed = name.trim();
  if (trimmed) {
    const parts = trimmed.split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return email.slice(0, 1).toUpperCase();
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Account menu — replaces the loose sign-out controls in the shell.
 * `sidebar` variant anchors to the desktop sidebar footer (opens upward);
 * `topbar` variant anchors to the mobile header (opens downward).
 */
export function UserMenu({
  variant,
  role,
  businessName,
}: {
  variant: "sidebar" | "topbar";
  role?: string;
  businessName?: string;
}) {
  const { data: session } = authClient.useSession();
  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { onContainerKeyDown } = useDropdownKeys({
    open,
    setOpen,
    containerRef: ref,
    triggerRef,
  });

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  async function handleSignOut() {
    setOpen(false);
    await signOut();
    // Full document navigation (not client-side routing): no SPA/bfcache
    // form-state survives, and `signedOut=1` tells the sign-in form to clear
    // any credentials the browser silently autofills on load.
    hardNavigate("/auth/signin?signedOut=1");
  }

  const user = session?.user;
  const name = user?.name || user?.email || "Account";
  const email = user?.email ?? "";
  const initials = initialsOf(user?.name ?? "", email);

  const trigger =
    variant === "sidebar" ? (
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu (${initials})`}
        className={cn(
          "flex h-9 items-center gap-2 text-sm text-slate-500 dark:text-zinc-400 transition-colors hover:text-slate-900",
          "dark:text-zinc-400 dark:hover:text-zinc-100",
          open && "text-slate-900 dark:text-zinc-100",
        )}
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-100 text-[11px] font-semibold text-primary-800 dark:bg-primary-900/50 dark:text-primary-300">
          {initials}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-text-muted transition-transform dark:text-zinc-400",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>
    ) : (
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu (${initials})`}
        className={cn(
          "flex size-11 items-center justify-center rounded-lg transition-colors",
          "hover:bg-slate-100 dark:hover:bg-zinc-800",
          open && "bg-slate-100 dark:bg-zinc-800",
        )}
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-primary-100 text-xs font-semibold text-primary-800 dark:bg-primary-900/50 dark:text-primary-300">
          {initials}
        </span>
      </button>
    );

  return (
    <div ref={ref} className="relative" onKeyDown={onContainerKeyDown}>
      {trigger}

      {open ? (
        <div
          role="menu" aria-orientation="vertical"
          aria-label="Account"
          className={cn(
            "z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-900",
            variant === "sidebar"
              ? "absolute bottom-full left-0 mb-1 w-56"
              : "absolute right-0 top-full mt-1 w-64",
          )}
        >
          {/* Account info */}
          <div className="p-4">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-100 text-sm font-semibold text-primary-800 dark:bg-primary-900/50 dark:text-primary-300">
                {initials}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">{name}</p>
                {email && email !== name ? (
                  <p className="truncate text-xs text-slate-500 dark:text-zinc-400">{email}</p>
                ) : null}
              </div>
            </div>

            <dl className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 dark:border-zinc-800">
              {user?.id ? (
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
                    Account ID
                  </dt>
                  <dd className="break-all font-mono text-xs text-slate-600 dark:text-zinc-300">{user.id}</dd>
                </div>
              ) : null}
              {role ? (
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
                    Role
                  </dt>
                  <dd className="text-xs text-slate-600 dark:text-zinc-300">{capitalize(role)}</dd>
                </div>
              ) : null}
              {businessName ? (
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
                    Business
                  </dt>
                  <dd className="truncate text-xs text-slate-600 dark:text-zinc-300">{businessName}</dd>
                </div>
              ) : null}
            </dl>
          </div>

          {/* Actions */}
          <div className="border-t border-slate-100 p-1 dark:border-zinc-800">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setPasswordOpen(true);
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 dark:text-zinc-300 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <KeyRound className="size-4 text-text-muted" aria-hidden />
              Change password…
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={handleSignOut}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 dark:text-zinc-300 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <LogOut className="size-4 text-text-muted" aria-hidden />
              Sign out
            </button>
          </div>
        </div>
      ) : null}

      <ChangePasswordDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}
