"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { Card } from "@/components/ui/display";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";

/**
 * Dashboard card: shows count of unmatched bank transactions.
 * Returns null when count = 0 (per GAPROADMAP.md spec).
 */
export function UnmatchedTransactionsCard({ className }: { className?: string }) {
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void clientApi<{ count: number }>("/api/bank-transactions/unmatched-count")
      .then((d) => setCount(d.count))
      .catch((e) => setError(errorMessage(e, "Failed to load")));
  }, []);

  if (error || count === null || count === 0) return null;

  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <AlertCircle className="size-4 text-amber-700 dark:text-amber-400" aria-hidden />
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Unmatched Bank Transactions</h2>
        </div>
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 border border-amber-200">
          {count}
        </span>
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
        {count === 1 ? "1 transaction" : `${count} transactions`} from your bank imports need matching to invoices.
      </p>
      <Link
        href="/bank-imports"
        className="mt-3 inline-flex h-11 items-center gap-2 rounded-lg bg-primary-50 px-3 text-sm font-medium text-primary-700 dark:text-primary-300 transition-colors hover:bg-primary-100"
      >
        Review &amp; match
      </Link>
    </Card>
  );
}
