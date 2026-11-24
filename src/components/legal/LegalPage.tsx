import type { ReactNode } from "react";
import Link from "next/link";
import { COPYRIGHT_NOTICE } from "@/lib/copyright";

/**
 * Standalone public layout for /terms and /privacy — no AppShell, no auth,
 * matching the /s/[token] page pattern. Renders a marked-draft notice until
 * the final legal text is confirmed.
 */
export function LegalPage({
  title,
  updated,
  notice,
  children,
}: {
  title: string;
  updated: string;
  /** Replaces the default "draft template" banner (pass `null` for none). */
  notice?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="min-h-dvh bg-slate-50 px-4 py-10 sm:py-14 dark:bg-zinc-950">
      <div className="mx-auto w-full max-w-3xl">
        <Link href="/" className="text-sm font-medium text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400">
          ← QuotetoTax
        </Link>

        <header className="mt-4">
          <h1 className="text-2xl font-semibold text-slate-900 sm:text-3xl dark:text-zinc-100">{title}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">Last updated: {updated}</p>
        </header>

        {notice === null ? null : (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-900 dark:text-amber-100">
            {notice ?? (
              <>
                <strong>Draft template.</strong> This page is a placeholder — the final legal text has not been
                confirmed yet and will be completed before launch.
              </>
            )}
          </div>
        )}

        <div className="mt-6 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8 dark:bg-zinc-900 dark:ring-zinc-700">{children}</div>

        <nav aria-label="Legal documents" className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
          <Link href="/terms" className="font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-400">
            Terms
          </Link>
          <Link href="/privacy" className="font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-400">
            Privacy
          </Link>
          <Link href="/cookies" className="font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-400">
            Cookies
          </Link>
          <Link href="/accessibility" className="font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-400">
            Accessibility
          </Link>
          <Link href="/legal/dpa" className="font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-400">
            DPA
          </Link>
          <Link href="/legal/governance" className="font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-400">
            Governance
          </Link>
          <Link href="/legal/security" className="font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-400">
            Security
          </Link>
          <Link href="/legal/incident-response" className="font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-400">
            Incident response
          </Link>
          <Link href="/legal/breach" className="font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-400">
            Data breach
          </Link>
        </nav>

        <footer className="mt-3 text-center text-xs text-slate-500 dark:text-zinc-400">
          {COPYRIGHT_NOTICE}
        </footer>
      </div>
    </main>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-8 first:mt-0">
      <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">{title}</h2>
      <div className="mt-2 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">{children}</div>
    </section>
  );
}

/** Placeholder paragraph — the marked-draft body for "text later". */
export function LegalDraft({ children }: { children?: ReactNode }) {
  return (
    <p className="text-slate-500 dark:text-zinc-400 italic">
      [Content to be completed — {children ?? "final wording pending"}]
    </p>
  );
}