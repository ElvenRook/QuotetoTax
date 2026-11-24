"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/Button";

const STORAGE_KEY = "qtt.cookie-banner-dismissed";

export function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) setVisible(true); // eslint-disable-line react-hooks/set-state-in-effect
    } catch {}
  }, []);

  if (!visible) return null;

  function dismiss() {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {}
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
            <Link href="/cookies" className="font-medium text-primary-700 underline underline-offset-2 hover:text-primary-800 dark:hover:text-primary-400 dark:text-primary-400">
              Cookie &amp; Storage Policy
            </Link>
            ,{" "}
            <Link href="/terms" className="font-medium text-primary-700 underline underline-offset-2 hover:text-primary-800 dark:hover:text-primary-400 dark:text-primary-400">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="font-medium text-primary-700 underline underline-offset-2 hover:text-primary-800 dark:hover:text-primary-400 dark:text-primary-400">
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
