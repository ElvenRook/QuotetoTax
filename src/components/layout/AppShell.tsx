"use client";

import { useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { LayoutDashboard, FileText, ReceiptText, CreditCard, RefreshCw, Users, Settings, CalendarDays, Plus, LogOut, CircleHelp, Wallet, Car, Briefcase, Landmark, Calculator, FileImage, FileSpreadsheet, ClipboardList, Package, Search, Truck, ShoppingCart, Shield, Clock, Database } from "lucide-react";
import { cn } from "@/lib/cn";
import { can, toAppRole } from "@/lib/rbac-utils";
import { signOut } from "@/lib/auth-client";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { OrgSwitcher, OrgSwitcherMobile } from "@/components/org/OrgSwitcher";
import { TeamSwitcher, TeamSwitcherMobile } from "@/components/team/TeamSwitcher";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { SessionWarningBanner } from "@/components/layout/SessionWarningBanner";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard:visibility" },
  { href: "/quotations", label: "Quotations", icon: FileText, permission: "quotations:visibility" },
  { href: "/invoices", label: "Invoices", icon: ReceiptText, permission: "invoices:visibility" },
  { href: "/credit-notes", label: "Credit Notes", icon: CreditCard, permission: "invoices:visibility" },
  { href: "/recurring-invoices", label: "Recurring", icon: RefreshCw, permission: "recurringInvoices:visibility" },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, permission: "calendar:visibility" },
  { href: "/expenses", label: "Expenses", icon: Wallet, permission: "expenses:visibility" },
  { href: "/bank-imports", label: "Bank Imports", icon: FileSpreadsheet, permission: "bank:visibility" },
  { href: "/receipts", label: "Receipts", icon: FileImage, permission: "expenses:visibility" },
  { href: "/mileage", label: "Mileage", icon: Car, permission: "mileage:visibility" },
  { href: "/time-tracking", label: "Time Tracking", icon: Clock, permission: "timeTracking:visibility" },
  { href: "/jobs", label: "Jobs", icon: Briefcase, permission: "jobs:visibility" },
  { href: "/suppliers", label: "Suppliers", icon: Truck, permission: "jobs:visibility" },
  { href: "/purchase-orders", label: "Purchase Orders", icon: ShoppingCart, permission: "jobs:visibility" },
  { href: "/assets", label: "Assets", icon: Package, permission: "assets:visibility" },
  { href: "/certificates", label: "Certificates", icon: Shield, permission: "certificates:visibility" },
  { href: "/cis", label: "CIS", icon: Landmark, permission: "cis:visibility" },
  { href: "/vat", label: "VAT", icon: Calculator, permission: "vat:visibility" },
  { href: "/self-assessment", label: "Self Assessment", icon: ClipboardList, permission: "selfAssessment:visibility" },
  { href: "/clients", label: "Clients", icon: Users, permission: "clients:visibility" },
  { href: "/import", label: "Import", icon: Database, permission: "settings:visibility" },
  { href: "/help", label: "Help", icon: CircleHelp, permission: "help:visibility" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings:visibility" },
] as const;

/** Mobile bottom tab bar items — subset with their own visibility permissions. */
const MOBILE_NAV = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard, permission: "dashboard:visibility" },
  { href: "/quotations", label: "Quotes", icon: FileText, permission: "quotations:visibility" },
  { href: "/invoices", label: "Invoices", icon: ReceiptText, permission: "invoices:visibility" },
  { href: "/credit-notes", label: "Credit", icon: CreditCard, permission: "invoices:visibility" },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, permission: "calendar:visibility" },
  { href: "/expenses", label: "Expenses", icon: Wallet, permission: "expenses:visibility" },
  { href: "/mileage", label: "Mileage", icon: Car, permission: "mileage:visibility" },
  { href: "/time-tracking", label: "Time", icon: Clock, permission: "timeTracking:visibility" },
  { href: "/clients", label: "Clients", icon: Users, permission: "clients:visibility" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings:visibility" },
] as const;

export function AppShell({
  businessName,
  children,
  uaChanged,
  role: roleProp,
  customPermissions,
}: {
  businessName: string;
  children: React.ReactNode;
  uaChanged?: boolean;
  role?: string;
  customPermissions?: string[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const role = toAppRole(roleProp);
  const perms = useMemo(() => customPermissions ?? [], [customPermissions]);

  const active = useMemo(() => {
    return (href: string) =>
      pathname === href || (href !== "/dashboard" && pathname.startsWith(href + "/"));
  }, [pathname]);

  // Filter NAV items by visibility permissions
  const visibleNav = useMemo(
    () => NAV.filter((item) => can(role, item.permission, perms)),
    [role, perms],
  );

  const visibleMobileNav = useMemo(
    () => MOBILE_NAV.filter((item) => can(role, item.permission, perms)),
    [role, perms],
  );

  async function handleSignOut() {
    await signOut();
    router.push("/auth/signin");
    router.refresh();
  }

  return (
    <div className="min-h-screen supports-[min-height:100dvh]:min-h-dvh bg-slate-50 dark:bg-zinc-950">
      {/* Desktop sidebar */}
      <aside className="print-hidden fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 lg:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary-700 text-white">
            <Mark />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">Quotation Master</p>
            <p className="truncate text-xs text-slate-400 dark:text-zinc-500">UK quotations, fast</p>
          </div>
        </div>

        <div className="px-3 pb-2">
          <OrgSwitcher />
        </div>

        <div className="px-3 pb-2">
          <TeamSwitcher />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2" aria-label="Main navigation">
          {can(role, "quotations:create", perms) && (
            <Link
              href="/quotations/new"
              className="mb-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary-700 text-sm font-medium text-white hover:bg-primary-800"
            >
              <Plus className="size-4" aria-hidden /> New quotation
            </Link>
          )}
          <ul className="flex flex-col gap-1">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const isActive = active(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-slate-200 px-4 py-4 dark:border-zinc-800">
          <p className="truncate text-xs font-medium text-slate-500 dark:text-zinc-400">{businessName}</p>
          <nav className="mt-2 flex items-center gap-3 text-xs text-slate-400 dark:text-zinc-500">
            <Link href="/terms" className="hover:text-slate-600 dark:hover:text-zinc-300">Terms</Link>
            <Link href="/privacy" className="hover:text-slate-600 dark:hover:text-zinc-300">Privacy</Link>
          </nav>
          <div className="mt-2 flex items-center gap-2">
            <NotificationBell />
            <ThemeToggle />
            <button
              onClick={() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }))}
              className="flex h-9 items-center gap-2 text-sm text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              type="button"
              title="Command palette (Ctrl+K)"
            >
              <Search className="size-4" aria-hidden /> <kbd className="hidden rounded border border-slate-200 px-1 py-0.5 text-[10px] font-medium text-slate-400 dark:border-zinc-700 dark:text-zinc-500 lg:inline">Ctrl K</kbd>
            </button>
            <button
              onClick={handleSignOut}
              className="flex h-9 items-center gap-2 text-sm text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              type="button"
            >
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="print-hidden sticky top-0 z-30 flex min-h-14 items-center justify-between border-b border-slate-200 bg-white px-4 pt-[env(safe-area-inset-top)] dark:border-zinc-800 dark:bg-zinc-900 lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary-700 text-white">
            <Mark />
          </div>
          <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Quotation Master</span>
        </Link>
        <div className="flex items-center gap-1">
          <OrgSwitcherMobile />
          <TeamSwitcherMobile />
          <NotificationBell />
          <ThemeToggle />
          {can(role, "help:visibility", perms) && (
            <Link
              href="/help"
              aria-label="Help"
              className="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <CircleHelp className="size-5" aria-hidden />
            </Link>
          )}
          <button
            onClick={handleSignOut}
            className="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            aria-label="Sign out"
          >
            <LogOut className="size-5" aria-hidden />
          </button>
        </div>
      </header>

      {/* Content */}
      <div className="lg:pl-60">
        <div className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 lg:pb-10 lg:pt-8">
          {uaChanged ? <SessionWarningBanner /> : null}
          {children}
        </div>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Quick navigation"
        className="print-hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 lg:hidden"
      >
        <div className="flex items-stretch justify-around pb-[env(safe-area-inset-bottom)]">
          {visibleMobileNav.map((item) => {
            const Icon = item.icon;
            return (
              <BottomLink
                key={item.href}
                href={item.href}
                label={item.label}
                icon={Icon}
                active={active(item.href)}
              />
            );
          })}
          {can(role, "quotations:create", perms) && (
            <Link
              href="/quotations/new"
              aria-label="New quotation"
              className="-mt-4 flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-700 text-white shadow-lg"
            >
              <Plus className="size-6" aria-hidden />
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}

function BottomLink({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium",
        active ? "text-primary-700 dark:text-primary-400" : "text-slate-500 dark:text-zinc-500",
      )}
    >
      <Icon className="size-5" aria-hidden />
      {label}
    </Link>
  );
}

function Mark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M9 14l2 2 4-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}