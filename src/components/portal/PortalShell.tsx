"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { SupportCta } from "@/components/ui/SupportCta";

interface PortalShellProps {
  children: React.ReactNode;
  clientName: string;
  businessName: string;
  /** Support address resolved server-side from SUPPORT_EMAIL. */
  supportEmail: string;
}

const NAV_ITEMS = [
  { href: "/portal", label: "Dashboard", icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1" },
  { href: "/portal/quotes", label: "Quotations", icon: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" },
  { href: "/portal/invoices", label: "Invoices", icon: "M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" },
  { href: "/portal/jobs", label: "Jobs", icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" },
];

export function PortalShell({ children, clientName, businessName, supportEmail }: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/portal/auth/signout", { method: "POST" });
      router.push("/portal/login");
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-dvh bg-gray-50">
      {/* Mobile top bar */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-gray-200 bg-white px-4 lg:hidden">
        <button
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
          className="inline-flex items-center justify-center rounded-md p-2 text-gray-500 dark:text-zinc-400 hover:bg-gray-100"
          aria-label="Toggle navigation"
        >
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d={mobileNavOpen ? "M6 18L18 6M6 6l12 12" : "M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"} />
          </svg>
        </button>
        <span className="text-sm font-semibold text-gray-900 truncate">{businessName}</span>
        <div className="w-8" />
      </header>

      {/* Mobile slide-out nav */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="fixed inset-0 bg-black/20" onClick={() => setMobileNavOpen(false)} />
          <nav className="fixed inset-y-0 left-0 w-72 bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-gray-200 px-4">
              <span className="text-sm font-semibold text-gray-900">Menu</span>
              <button onClick={() => setMobileNavOpen(false)} className="p-1 text-gray-400 hover:text-gray-600">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-3 py-4">
              <p className="px-3 text-xs font-medium text-gray-500 dark:text-zinc-400 uppercase tracking-wider">Signed in as</p>
              <p className="mt-1 px-3 truncate text-sm font-medium text-gray-900">{clientName}</p>
            </div>
            <ul className="space-y-1 px-3">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      pathname === item.href || (item.href !== "/portal" && pathname.startsWith(item.href))
                        ? "bg-emerald-50 text-emerald-700"
                        : "text-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
                    </svg>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="absolute bottom-0 left-0 right-0 border-t border-gray-200 p-3">
              <div className="mb-2 flex justify-center">
                <SupportCta email={supportEmail} context="this portal" />
              </div>
              <button
                onClick={handleSignOut}
                disabled={signingOut}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
                </svg>
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          </nav>
        </div>
      )}

      {/* Desktop layout */}
      <div className="hidden lg:flex lg:min-h-dvh">
        {/* Sidebar */}
        <aside className="fixed inset-y-0 left-0 flex w-64 flex-col border-r border-gray-200 bg-white">
          <div className="flex h-16 items-center gap-3 border-b border-gray-200 px-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-sm font-bold text-white">
              {businessName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">{businessName}</p>
              <p className="truncate text-xs text-gray-500 dark:text-zinc-400">Client Portal</p>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4">
            <ul className="space-y-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      pathname === item.href || (item.href !== "/portal" && pathname.startsWith(item.href))
                        ? "bg-emerald-50 text-emerald-700"
                        : "text-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
                    </svg>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="border-t border-gray-200 p-4">
            <p className="truncate text-xs text-gray-500 dark:text-zinc-400">Signed in as</p>
            <p className="truncate text-sm font-medium text-gray-900">{clientName}</p>
            <div className="mt-2 flex justify-center">
              <SupportCta email={supportEmail} context="this portal" className="inline-flex min-h-11 items-center justify-center rounded-lg px-2 py-2 text-xs text-gray-500 transition-colors hover:text-gray-700 hover:underline" />
            </div>
            <button
              onClick={handleSignOut}
              disabled={signingOut}
              className="mt-3 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
            >
              <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
              </svg>
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 pl-64">
          <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
        </main>
      </div>

      {/* Mobile content */}
      <div className="lg:hidden">
        <div className="mx-auto max-w-5xl px-4 py-6 pb-24">{children}</div>
      </div>
    </div>
  );
}
