"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/Button";

const STORAGE_KEY = "qm.cookie-banner-dismissed";

/**
 * Informational cookie notice — the app only sets essential sign-in cookies
 * (qm.* session, 30-day), which need no consent under PECR, so this banner
 * explains rather than gates. Dismissal persists in localStorage.
 */
export function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      setVisible(!localStorage.getItem(STORAGE_KEY));
    } catch {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  function dismiss() {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Storage unavailable — banner reappears next load; harmless.
    }
    setVisible(false);
  }

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white shadow-[0_-4px_16px_rgba(15,23,42,0.06)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-[0_-4px_16px_rgba(0,0,0,0.3)]"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-start gap-3">
          <Cookie className="mt-0.5 size-5 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden />
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            We use essential cookies to keep you signed in and secure. No tracking, no ads. See our{" "}
            <Link href="/terms" className="font-medium text-primary-700 underline underline-offset-2 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="font-medium text-primary-700 underline underline-offset-2 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300">
              Privacy Policy</Link>
            .
          </p>
        </div>
        <Button type="button" onClick={dismiss} className="shrink-0">
          Got it
        </Button>
      </div>
    </div>
  );
}