"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, Plus, ChevronDown, Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/cn";
import { useDropdownKeys } from "@/components/ui/use-dropdown-keys";

interface Org {
  id: string;
  name: string;
  slug: string;
  role: string;
  logo?: string | null;
}

export function OrgSwitcher() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { onContainerKeyDown } = useDropdownKeys({
    open,
    setOpen,
    containerRef: ref,
    triggerRef,
  });

  const activeOrgId = session?.session?.activeOrganizationId;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await authClient.organization.list();
        if (!cancelled && res.data) {
          setOrgs(res.data as unknown as Org[]);
        }
      } catch {
        // silently fail — user may not have any orgs
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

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

  const currentOrg = orgs.find((o) => o.id === activeOrgId);

  async function handleSwitch(orgId: string) {
    if (orgId === activeOrgId) {
      setOpen(false);
      return;
    }
    setSwitching(orgId);
    try {
      const res = await authClient.organization.setActive({
        organizationId: orgId,
      });
      if (!res.error) {
        setOpen(false);
        router.refresh();
      }
    } finally {
      setSwitching(null);
    }
  }

  if (sessionPending || loading) {
    return (
      <div className="flex items-center gap-2 px-3 py-2">
        <Loader2 className="size-4 animate-spin text-text-muted" />
        <span className="text-xs text-text-muted">Loading orgs…</span>
      </div>
    );
  }

  if (!session || orgs.length === 0) return null;

  return (
    <div ref={ref} className="relative" onKeyDown={onContainerKeyDown}>
      {/* Trigger */}
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors",
          "hover:bg-slate-100 dark:hover:bg-zinc-800",
          open && "bg-slate-100 dark:bg-zinc-800",
        )}
      >
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400">
          <Building2 className="size-4" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">
            {currentOrg?.name ?? "Select organization"}
          </p>
          {currentOrg ? (
            <p className="truncate text-xs capitalize text-text-muted">
              {currentOrg.role}
            </p>
          ) : null}
        </div>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-text-muted transition-transform dark:text-zinc-400",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {/* Dropdown */}
      {open ? (
        <div
          role="listbox" aria-orientation="vertical"
          aria-label="Organizations"
          className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="max-h-60 overflow-y-auto p-1">
            {orgs.map((org) => {
              const isActive = org.id === activeOrgId;
              const isSwitching = switching === org.id;
              return (
                <button
                  key={org.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  disabled={isSwitching}
                  onClick={() => handleSwitch(org.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                    isActive
                      ? "bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300"
                      : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800",
                  )}
                >
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-slate-100 dark:bg-zinc-800">
                    <Building2 className="size-3.5 text-slate-500 dark:text-zinc-400" aria-hidden />
                  </div>
                  <span className="min-w-0 flex-1 truncate font-medium">{org.name}</span>
                  {isActive ? (
                    <Check className="size-4 shrink-0 text-primary-600 dark:text-primary-400" aria-label="Active" />
                  ) : null}
                  {isSwitching ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-text-muted" />
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="border-t border-slate-100 p-1 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push("/onboarding");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-500 dark:text-zinc-400 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Plus className="size-4" aria-hidden />
              Create organization
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Compact mobile version — just the org name with a chevron,
 * designed for the top bar.
 */
export function OrgSwitcherMobile() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { onContainerKeyDown } = useDropdownKeys({
    open,
    setOpen,
    containerRef: ref,
    triggerRef,
  });

  const activeOrgId = session?.session?.activeOrganizationId;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await authClient.organization.list();
        if (!cancelled && res.data) {
          setOrgs(res.data as unknown as Org[]);
        }
      } catch {
        // silently fail
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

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

  const currentOrg = orgs.find((o) => o.id === activeOrgId);

  if (sessionPending || loading || !session || orgs.length <= 1) return null;

  async function handleSwitch(orgId: string) {
    if (orgId === activeOrgId) {
      setOpen(false);
      return;
    }
    setSwitching(orgId);
    try {
      const res = await authClient.organization.setActive({
        organizationId: orgId,
      });
      if (!res.error) {
        setOpen(false);
        router.refresh();
      }
    } finally {
      setSwitching(null);
    }
  }

  return (
    <div ref={ref} className="relative" onKeyDown={onContainerKeyDown}>
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex items-center gap-1 rounded-lg px-2 py-1.5 text-left transition-colors",
          "hover:bg-slate-100 dark:hover:bg-zinc-800",
          open && "bg-slate-100 dark:bg-zinc-800",
        )}
      >
        <Building2 className="size-4 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden />
        <span className="max-w-[120px] truncate text-xs font-medium text-slate-700 dark:text-zinc-300">
          {currentOrg?.name ?? "Org"}
        </span>
        <ChevronDown
          className={cn(
            "size-3 shrink-0 text-text-muted transition-transform dark:text-zinc-400",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          role="listbox" aria-orientation="vertical"
          aria-label="Organizations"
          className="absolute right-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="max-h-60 overflow-y-auto p-1">
            {orgs.map((org) => {
              const isActive = org.id === activeOrgId;
              const isSwitching = switching === org.id;
              return (
                <button
                  key={org.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  disabled={isSwitching}
                  onClick={() => handleSwitch(org.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                    isActive
                      ? "bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300"
                      : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800",
                  )}
                >
                  <Building2 className="size-3.5 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{org.name}</span>
                  {isActive ? (
                    <Check className="size-4 shrink-0 text-primary-600 dark:text-primary-400" />
                  ) : null}
                  {isSwitching ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-text-muted" />
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="border-t border-slate-100 p-1 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push("/onboarding");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-500 dark:text-zinc-400 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Plus className="size-4" aria-hidden />
              Create organization
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
