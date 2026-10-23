"use client";

import { useMemo } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { LayoutDashboard, FileText, ReceiptText, CreditCard, RefreshCw, Users, Settings, CalendarDays, Plus, CircleHelp, Wallet, Car, Briefcase, Landmark, Calculator, FileImage, FileSpreadsheet, ClipboardList, Package, Search, Truck, ShoppingCart, Shield, Clock, Database, HardHat } from "lucide-react";
import { cn } from "@/lib/cn";
import { can, toAppRole } from "@/lib/rbac-utils";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { OrgSwitcher, OrgSwitcherMobile } from "@/components/org/OrgSwitcher";
import { TeamSwitcher, TeamSwitcherMobile } from "@/components/team/TeamSwitcher";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { SessionWarningBanner } from "@/components/layout/SessionWarningBanner";
import { UserMenu } from "@/components/layout/UserMenu";
import { AppBrandMark } from "@/components/branding/AppBrandMark";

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
  { href: "/workers", label: "Workers", icon: HardHat, permission: "workers:visibility" },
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
  const role = toAppRole(roleProp);
  // Calendar (incl. dispatch) needs horizontal room for the month grid + DayPanel
  const isWide = pathname === "/calendar" || pathname.startsWith("/calendar/");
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

  return (
    <div className="min-h-screen supports-[min-height:100dvh]:min-h-dvh bg-slate-50 dark:bg-zinc-950">
      {/* Skip link — first tabbable element; reveals itself on keyboard focus.
          tabIndex={0} is required: WebKit (Playwright + Safari with default
          settings) skips plain anchors in sequential focus navigation. */}
      <a
        href="#main"
        tabIndex={0}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary-700 focus:px-4 focus:py-3 focus:text-sm focus:font-medium focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="print-hidden fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 lg:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary-700 text-white">
            <Mark />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">QuotetoTax</p>
            <p className="truncate text-xs text-text-muted">UK quotations, fast</p>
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
                        : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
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
          <nav className="mt-2 flex items-center gap-3 text-xs text-text-muted">
            <Link href="/terms" className="hover:text-slate-600 dark:hover:text-zinc-300">Terms</Link>
            <Link href="/privacy" className="hover:text-slate-600 dark:hover:text-zinc-300">Privacy</Link>
            <Link href="/accessibility" className="hover:text-slate-600 dark:hover:text-zinc-300">Accessibility</Link>
          </nav>
          <div className="mt-2 flex items-center gap-2">
            <NotificationBell variant="sidebar" />
            <ThemeToggle />
            <button
              onClick={() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }))}
              className="flex h-9 items-center gap-2 text-sm text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              type="button"
              aria-label="Command palette, Ctrl K"
              title="Command palette (Ctrl K)"
            >
              <Search className="size-4" aria-hidden /> <kbd className="hidden rounded border border-slate-200 px-1 py-0.5 text-[10px] font-medium text-text-muted dark:border-zinc-700 dark:text-zinc-400 lg:inline">Ctrl K</kbd>
            </button>
            <UserMenu variant="sidebar" role={roleProp} businessName={businessName} />
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="print-hidden sticky top-0 z-30 flex min-h-14 items-center justify-between border-b border-slate-200 bg-white px-4 pt-[env(safe-area-inset-top)] dark:border-zinc-800 dark:bg-zinc-900 lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary-700 text-white">
            <Mark />
          </div>
          <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">QuotetoTax</span>
        </Link>
        <div className="flex items-center gap-1">
          <OrgSwitcherMobile />
          <TeamSwitcherMobile />
          <NotificationBell variant="topbar" />
          <ThemeToggle />
          {can(role, "help:visibility", perms) && (
            <Link
              href="/help"
              aria-label="Help"
              className="flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <CircleHelp className="size-5" aria-hidden />
            </Link>
          )}
          <UserMenu variant="topbar" role={roleProp} businessName={businessName} />
        </div>
      </header>

      {/* Content */}
      <div className="lg:pl-60">
        <main
          id="main"
          tabIndex={-1}
          className={`mx-auto px-4 py-6 pb-24 sm:px-6 lg:pb-10 lg:pt-8 ${
            isWide ? "max-w-[1600px]" : "max-w-6xl"
          }`}
        >
          {uaChanged ? <SessionWarningBanner /> : null}
          {children}
        </main>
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
        // 10 tabs + the FAB need ~421px with labels; icon-only below sm keeps
        // the row inside 320px (labels return at ≥640px). py-3 → 44px tall.
        "flex flex-1 flex-col items-center gap-0.5 py-3 text-[11px] font-medium",
        active ? "text-primary-700 dark:text-primary-400" : "text-text-muted",
      )}
    >
      <Icon className="size-5" aria-hidden />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </Link>
  );
}

function Mark() {
  return <AppBrandMark className="size-[18px]" />;
}