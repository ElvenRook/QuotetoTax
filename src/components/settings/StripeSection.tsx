"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, RefreshCw, AlertTriangle, CheckCircle2, Clock, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { cn } from "@/lib/cn";

type OnboardingStatus = "pending" | "in_progress" | "active" | "restricted" | "disabled";

interface OnboardingInfo {
  status: OnboardingStatus;
  accountId: string | null;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirements: string[];
}

interface StripeSectionProps {
  settings: Record<string, string | number | boolean | null>;
  setS: (k: string, v: string | number | boolean | null) => void;
}

const statusConfig: Record<OnboardingStatus, { label: string; color: string; icon: typeof CheckCircle2 }> = {
  pending: { label: "Not started", color: "text-slate-500 bg-slate-50", icon: Clock },
  in_progress: { label: "In progress", color: "text-amber-700 bg-amber-50", icon: Clock },
  active: { label: "Connected", color: "text-emerald-700 bg-emerald-50", icon: CheckCircle2 },
  restricted: { label: "Action required", color: "text-red-700 bg-red-50", icon: AlertTriangle },
  disabled: { label: "Disabled", color: "text-red-700 bg-red-50", icon: AlertTriangle },
};

export function StripeSection({ settings, setS }: StripeSectionProps) {
  const stripeEnabled = Boolean(settings.stripeEnabled);
  const [onboarding, setOnboarding] = useState<OnboardingInfo | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [starting, setStarting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    if (!stripeEnabled) {
      setOnboarding(null);
      setLoadingStatus(false);
      return;
    }
    try {
      setLoadingStatus(true);
      const data = await clientApi<OnboardingInfo>("/api/stripe/onboarding");
      setOnboarding(data);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Failed to load Stripe status"));
    } finally {
      setLoadingStatus(false);
    }
  }, [stripeEnabled]);

  useEffect(() => {
    void fetchStatus(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [fetchStatus]);

  async function startOnboarding() {
    try {
      setStarting(true);
      setError(null);
      const data = await clientApi<{ url: string }>("/api/stripe/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "individual" }),
      });
      window.location.href = data.url;
    } catch (e) {
      setError(errorMessage(e, "Failed to start Stripe onboarding"));
      setStarting(false);
    }
  }

  async function refreshLink() {
    try {
      setRefreshing(true);
      setError(null);
      const data = await clientApi<{ url: string }>("/api/stripe/onboarding/refresh");
      window.location.href = data.url;
    } catch (e) {
      setError(errorMessage(e, "Failed to refresh onboarding link"));
      setRefreshing(false);
    }
  }

  function handleToggle() {
    const next = !stripeEnabled;
    setS("stripeEnabled", next);
    if (!next) {
      setOnboarding(null);
    }
  }

  const status = onboarding?.status ?? "pending";
  const cfg = statusConfig[status];
  const StatusIcon = cfg.icon;
  const hasRequirements = onboarding && onboarding.requirements.length > 0;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-gray-900">Stripe Integration</h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-zinc-400">
          Accept card payments, Direct Debit, and bank transfers via Stripe.
          We use Stripe Connect so you never share API keys — onboarding is handled securely by Stripe.
        </p>
      </div>

      {/* Enable toggle */}
      <div className="flex items-center gap-3">
        <label className="relative inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={stripeEnabled}
            onChange={handleToggle}
            className="peer sr-only"
          />
          <div className="peer h-6 w-11 rounded-full bg-gray-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all peer-checked:bg-emerald-600 peer-checked:after:translate-x-full" />
          <span className="text-sm font-medium text-gray-700">
            {stripeEnabled ? "Stripe enabled" : "Stripe disabled"}
          </span>
        </label>
      </div>

      {/* Status badge (when enabled) */}
      {stripeEnabled && (
        <div className="space-y-4">
          {loadingStatus ? (
            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-zinc-400">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Loading Stripe status…
            </div>
          ) : (
            <>
              {/* Status badge */}
              <div className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium", cfg.color)}>
                <StatusIcon className="size-3.5" aria-hidden />
                {cfg.label}
              </div>

              {/* State-specific content */}
              {status === "pending" && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <p className="text-xs text-amber-800">
                    Your business needs a Stripe Connected Account to accept online payments.
                    Stripe handles all KYC and verification through their secure hosted onboarding.
                  </p>
                  <Button
                    type="button"
                    size="md"
                    className="mt-3"
                    loading={starting}
                    loadingLabel="Redirecting to Stripe…"
                    onClick={startOnboarding}
                  >
                    Set up Stripe
                    <ExternalLink className="size-3.5" aria-hidden />
                  </Button>
                </div>
              )}

              {status === "in_progress" && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <p className="text-xs text-amber-800">
                    Stripe onboarding is in progress. Complete the verification steps in Stripe&apos;s secure portal
                    to start accepting payments.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button
                      type="button"
                      size="md"
                      loading={refreshing}
                      loadingLabel="Refreshing…"
                      onClick={refreshLink}
                    >
                      Continue Stripe Setup
                      <ExternalLink className="size-3.5" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      onClick={() => void fetchStatus()}
                    >
                      <RefreshCw className="size-3.5" aria-hidden />
                      Check status
                    </Button>
                  </div>
                </div>
              )}

              {status === "active" && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 size-4 text-emerald-700 dark:text-emerald-400" aria-hidden />
                    <div>
                      <p className="text-sm font-medium text-emerald-900">Stripe is connected</p>
                      <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                        Account: <code className="font-mono">{onboarding?.accountId}</code>
                      </p>
                      <p className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                        Charges: {onboarding?.chargesEnabled ? "enabled" : "disabled"} · Payouts: {onboarding?.payoutsEnabled ? "enabled" : "disabled"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {(status === "restricted" || status === "disabled") && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 size-4 text-red-600 dark:text-red-400" aria-hidden />
                    <div>
                      <p className="text-sm font-medium text-red-900">
                        {status === "disabled" ? "Stripe account disabled" : "Action required"}
                      </p>
                      {hasRequirements && (
                        <ul className="mt-2 list-inside list-disc space-y-0.5 text-xs text-red-700">
                          {onboarding.requirements.map((req) => (
                            <li key={req}>{formatRequirement(req)}</li>
                          ))}
                        </ul>
                      )}
                      <Button
                        type="button"
                        size="md"
                        className="mt-3"
                        loading={refreshing}
                        loadingLabel="Redirecting…"
                        onClick={refreshLink}
                      >
                        Fix Requirements
                        <ExternalLink className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {onboarding?.accountId && (
                <div className="flex items-center gap-2">
                  <a
                    href="https://dashboard.stripe.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400"
                  >
                    Open Stripe Dashboard
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Payment Methods info card */}
      <div className="space-y-4">
        <h4 className="text-sm font-medium text-gray-700">Payment Methods</h4>
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-emerald-700 dark:text-emerald-400">●</span>
              <div>
                <p className="font-medium text-gray-900">Card Payments</p>
                <p className="text-xs text-gray-500 dark:text-zinc-400">Instant processing. UK cards 1.5% + 20p, EU cards 2.5% + 20p.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-blue-600">●</span>
              <div>
                <p className="font-medium text-gray-900">Direct Debit (BACS)</p>
                <p className="text-xs text-gray-500 dark:text-zinc-400">4-7 business days. 1% (min 20p, max £4). Non-appealable.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-purple-600">●</span>
              <div>
                <p className="font-medium text-gray-900">Bank Transfer (Stripe)</p>
                <p className="text-xs text-gray-500 dark:text-zinc-400">Virtual account per payment. 1-3 business days. No extra fees.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-gray-500 dark:text-zinc-400">●</span>
              <div>
                <p className="font-medium text-gray-900">Manual Bank Transfer</p>
                <p className="text-xs text-gray-500 dark:text-zinc-400">
                  Shows your real bank details. Client pays via FPS/CHAPS.
                  Configure under &quot;Bank details&quot; tab.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bank Payment Reference */}
      <div className="space-y-4">
        <Field label="Bank Payment Reference" htmlFor="bankPaymentReference" hint="Optional prefix for manual bank transfers (e.g. ACME)">
          <Input
            id="bankPaymentReference"
            value={String(settings.bankPaymentReference ?? "")}
            onChange={(e) => setS("bankPaymentReference", e.target.value)}
            placeholder="e.g. ACME"
          />
        </Field>
        <p className="text-xs text-gray-500 dark:text-zinc-400">
          When set, manual bank transfer references will be formatted as <code>ACME/INV-00001</code>.
          Leave blank to use the invoice number alone.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function formatRequirement(req: string): string {
  return req
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
