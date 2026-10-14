"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Calculator } from "lucide-react";
import { Card } from "@/components/ui/display";
import { clientApi } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";

interface VatComputation {
  id: string;
  periodStart: string;
  periodEnd: string;
  netVatDuePence: number;
  computedAt: string;
}

export function VatLiabilityCard({ className }: { className?: string }) {
  const [latest, setLatest] = useState<VatComputation | null>(null);

  const load = useCallback(() => {
    clientApi<{ computations: VatComputation[] }>("/api/vat/computations")
      .then((data) => {
        const comps = data.computations;
        if (comps && comps.length > 0) {
          setLatest(comps[0]);
        }
      })
      .catch(() => {
        // Non-critical — don't block the dashboard
      });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!latest) return null;

  return (
    <Card className={className}>
      <Link href="/vat" className="block px-4 py-3 transition-colors hover:bg-slate-50">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
            <Calculator className="size-5" aria-hidden />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-slate-900">Latest VAT computation</p>
            <p className="text-lg font-semibold text-slate-900">
              {formatPenceAsGBP(latest.netVatDuePence)}
            </p>
          </div>
        </div>
        <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          {new Date(latest.periodStart).toLocaleDateString("en-GB")} – {new Date(latest.periodEnd).toLocaleDateString("en-GB")}
          {" · "}
          {cn(
            latest.netVatDuePence > 0 ? "amount due to HMRC" : latest.netVatDuePence < 0 ? "refund due from HMRC" : "no VAT due",
          )}
        </div>
      </Link>
    </Card>
  );
}
