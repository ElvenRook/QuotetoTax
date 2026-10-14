"use client";

import { useState } from "react";
import { HelpCircle } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";

export function IntroCard() {
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("sa-intro-dismissed") === "true";
  });
  const [expanded, setExpanded] = useState(false);

  if (dismissed) return null;

  function dismiss() {
    localStorage.setItem("sa-intro-dismissed", "true");
    setDismissed(true);
  }

  return (
    <Card className="border border-primary-200 bg-primary-50/40">
      <div className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="size-5 text-primary-600" />
            <h2 className="text-sm font-semibold text-primary-800 dark:text-primary-300">New to Self Assessment?</h2>
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" onClick={() => setExpanded(!expanded)}>
              {expanded ? "Less" : "More"}
            </Button>
            <Button variant="ghost" onClick={dismiss}>Dismiss</Button>
          </div>
        </div>
        <div className="mt-2 space-y-2 text-xs text-primary-700 dark:text-primary-400">
          <p>
            <strong>What is Self Assessment?</strong> It&apos;s how HMRC collects income tax from self-employed people, landlords, and anyone with income outside PAYE. You submit a tax return once a year and pay by <strong>31 January</strong>.
          </p>
          {expanded && (
            <>
              <p>
                <strong>Key deadlines:</strong> 31 October (paper filing) or 31 January (online filing) following the end of the tax year. Late filing incurs a £100 penalty, increasing over time.
              </p>
              <p>
                <strong>How this tool works:</strong> Your trading income (invoices + expenses) is auto-computed from your QuotetoTax data. The sections below are for additional information that goes on your SA100 return — employment, savings, dividends, pensions, etc. Fill in only what applies to you.
              </p>
              <p>
                <strong>Sections that don&apos;t apply to you? Skip them.</strong> Most sole traders only need the trading income (auto-filled) and maybe savings or property income.
              </p>
              <div className="rounded-lg bg-white/60 p-3">
                <p className="font-semibold text-primary-800 dark:text-primary-300">Which sections apply?</p>
                <ul className="mt-1 space-y-1 text-primary-600">
                  <li>• <strong>Trading Income</strong> — always applies (auto-filled)</li>
                  <li>• <strong>Employment</strong> — if you have PAYE income alongside self-employment</li>
                  <li>• <strong>Property</strong> — if you rent out UK property</li>
                  <li>• <strong>Savings</strong> — if you earned bank interest</li>
                  <li>• <strong>Dividends</strong> — if you own shares/funds that paid dividends</li>
                  <li>• <strong>Capital Gains</strong> — if you sold assets above the annual exempt amount</li>
                  <li>• <strong>Pensions &amp; Gift Aid</strong> — if you made personal pension contributions or Gift Aid donations</li>
                  <li>• <strong>Capital Allowances</strong> — if you claimed AIA, WDA, or other allowances</li>
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
