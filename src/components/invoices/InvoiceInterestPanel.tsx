"use client";

import { useEffect, useState } from "react";
import { Gavel } from "lucide-react";
import { Spinner } from "@/components/ui/display";
import { formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import type { InvoiceDto } from "@/server/invoices";

interface InterestState {
  statutoryRateBp: number;
  daysLate: number;
  dailyInterestPence: number;
  interestPence: number;
  compensationPence: number;
  outstandingPence: number;
  baseRateBp: number;
}

export function InvoiceInterestPanel({ invoice }: { invoice: InvoiceDto }) {
  const [data, setData] = useState<InterestState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/invoices/${invoice.id}/interest`);
        const body = (await res.json()) as { ok?: boolean; error?: string; data?: InterestState };
        if (!res.ok || !body.ok) throw new Error(body?.error ?? "Could not compute interest");
        if (alive) setData(body.data ?? null);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Could not compute interest");
      }
    })();
    return () => {
      alive = false;
    };
  }, [invoice.id]);

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
        <Gavel className="size-4" aria-hidden /> Late Payment Act 1998
      </h3>
      <p className="mt-1 text-xs text-amber-800">
        B2B invoices may charge statutory interest (Bank of England base + 8%) plus fixed compensation on the unpaid amount.
      </p>

      {!data && !error ? (
        <div className="flex justify-center py-4">
          <Spinner />
        </div>
      ) : error ? (
        <p className="mt-2 text-xs text-red-700">{error}</p>
      ) : data ? (
        <div className="mt-3 space-y-1.5 text-sm">
          <div className="flex justify-between text-amber-900">
            <span>Days late</span>
            <span className="font-medium">{data.daysLate} day{data.daysLate === 1 ? "" : "s"}</span>
          </div>
          <div className="flex justify-between text-amber-900">
            <span>Statutory rate</span>
            <span className="font-medium">{formatBpAsPercent(data.statutoryRateBp)} p.a.</span>
          </div>
          <div className="flex justify-between text-amber-900">
            <span>Daily interest</span>
            <span className="font-medium">{formatPenceAsGBP(data.dailyInterestPence)}/day</span>
          </div>
          <div className="flex justify-between text-amber-900">
            <span>Interest so far</span>
            <span className="font-bold">{formatPenceAsGBP(data.interestPence)}</span>
          </div>
          <div className="flex justify-between text-amber-900">
            <span>Fixed compensation</span>
            <span className="font-medium">{formatPenceAsGBP(data.compensationPence)}</span>
          </div>
          <p className="border-t border-amber-200 pt-2 text-xs text-amber-700">
            Add these to the reminder letter and claim before pursuing. Figures are indicative; seek advice for a formal claim.
          </p>
        </div>
      ) : null}
    </div>
  );
}