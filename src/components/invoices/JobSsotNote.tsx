"use client";

import { useState } from "react";
import Link from "next/link";
import { Briefcase, ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

const STORAGE_KEY = "invoice-ssot-dismissed";

export function JobSsotNote({ className }: { className?: string }) {
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(STORAGE_KEY) === "true";
  });

  if (dismissed) return null;

  function dismiss() {
    localStorage.setItem(STORAGE_KEY, "true");
    setDismissed(true);
  }

  return (
    <Card className={cn("border border-primary-200 bg-primary-50/40", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="flex min-w-0 items-start gap-2">
          <Briefcase className="mt-0.5 size-5 shrink-0 text-primary-600" aria-hidden />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-primary-800 dark:text-primary-300">Invoice from the Jobs section</h2>
            <p className="mt-1 text-xs leading-relaxed text-primary-700 dark:text-primary-400">
              Jobs are where you add costs - labour, materials, purchase orders - so the invoice created there is
              the real total. Invoicing a quotation directly skips any costs you add later.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Link
            href="/jobs"
            className="inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-primary-700 dark:text-primary-300 hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
          >
            Go to Jobs
            <ArrowRight className="size-4" aria-hidden />
          </Link>
          <Button variant="ghost" onClick={dismiss}>
            Dismiss
          </Button>
        </div>
      </div>
    </Card>
  );
}
