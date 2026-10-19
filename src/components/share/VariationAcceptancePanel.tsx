"use client";

import { useState } from "react";
import { Check, X, Loader2 } from "lucide-react";
import { formatPenceAsGBP } from "@/lib/money";
import { MarkdownRenderer } from "@/components/ui/MarkdownRenderer";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import type { ShareViewDto } from "@/server/shares";

type VariationData = NonNullable<ShareViewDto["variation"]>;

interface VariationAcceptancePanelProps {
  token: string;
  variation: VariationData;
  termsAndConditions: string | null;
  businessName: string;
}

export function VariationAcceptancePanel({
  token,
  variation,
  termsAndConditions,
  businessName,
}: VariationAcceptancePanelProps) {
  if (variation.status === "APPROVED" || variation.acceptedAt) {
    return (
      <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-100">
            <Check className="size-4 text-emerald-700" />
          </div>
          <div>
            <p className="text-sm font-semibold text-emerald-800">Variation approved</p>
            {variation.acceptedByName && (
              <p className="mt-0.5 text-xs text-emerald-700">
                Accepted by {variation.acceptedByName}
                {variation.acceptedAt
                  ? ` on ${new Date(variation.acceptedAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`
                  : ""}
              </p>
            )}
            <p className="mt-0.5 text-xs text-emerald-700">
              The contract total now includes this variation ({formatPenceAsGBP(variation.grandDeltaPence)}).
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (variation.status === "DECLINED" || variation.declinedAt) {
    return (
      <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-100">
            <X className="size-4 text-amber-700" />
          </div>
          <div>
            <p className="text-sm font-semibold text-amber-800">Variation declined</p>
            {variation.declineReason && (
              <p className="mt-0.5 text-xs text-amber-700">Reason: {variation.declineReason}</p>
            )}
            <p className="mt-0.5 text-xs text-amber-700">The contract is unchanged.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <VariationForm
      token={token}
      variation={variation}
      termsAndConditions={termsAndConditions}
      businessName={businessName}
    />
  );
}

function VariationForm({
  token,
  variation,
  termsAndConditions,
  businessName,
}: {
  token: string;
  variation: VariationData;
  termsAndConditions: string | null;
  businessName: string;
}) {
  const [mode, setMode] = useState<"idle" | "accept" | "decline">("idle");
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<"accepted" | "declined" | null>(null);

  async function handleAccept() {
    if (!name.trim()) {
      setError("Please enter your name to accept.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/share/${token}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to accept the variation.");
        return;
      }
      setSuccess("accepted");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDecline() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/share/${token}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          reason: reason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to decline the variation.");
        return;
      }
      setSuccess("declined");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (success === "accepted") {
    return (
      <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
        <Check className="mx-auto size-8 text-emerald-700" />
        <p className="mt-2 text-sm font-semibold text-emerald-800">Variation approved</p>
        <p className="mt-1 text-xs text-emerald-700">
          Thank you, {name}. {businessName} has been notified and the contract total has been updated.
        </p>
      </div>
    );
  }

  if (success === "declined") {
    return (
      <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center">
        <X className="mx-auto size-8 text-amber-700" />
        <p className="mt-2 text-sm font-semibold text-amber-800">Variation declined</p>
        <p className="mt-1 text-xs text-amber-700">The contract is unchanged. {businessName} has been notified.</p>
      </div>
    );
  }

  if (mode === "idle") {
    return (
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => setMode("accept")}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
        >
          <Check className="size-4" />
          Approve this variation
        </button>
        <button
          type="button"
          onClick={() => setMode("decline")}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-500 bg-white px-6 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
        >
          <X className="size-4" />
          Decline
        </button>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-4">
      {termsAndConditions && (
        <CollapsibleSection title="Terms & Conditions">
          <MarkdownRenderer content={termsAndConditions} className="text-xs" />
        </CollapsibleSection>
      )}

      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
        <p className="mb-3 text-sm font-medium text-gray-900">
          {mode === "accept"
            ? "Type your name to approve this variation"
            : "Optionally provide a reason for declining"}
        </p>

        {error && (
          <div role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="space-y-3">
          {mode === "accept" && (
            <div>
              <div className="rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-700">
                <div className="flex justify-between">
                  <span>Variation (net)</span>
                  <span className="font-medium text-gray-900">
                    {formatPenceAsGBP(variation.amountPence)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span>VAT</span>
                  <span className="font-medium text-gray-900">
                    {formatPenceAsGBP(variation.vatDeltaPence)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between border-t border-gray-100 pt-1 font-semibold text-gray-900">
                  <span>Total added</span>
                  <span>{formatPenceAsGBP(variation.grandDeltaPence)}</span>
                </div>
                <div className="mt-2 flex justify-between border-t border-gray-100 pt-2">
                  <span className="text-gray-500">Contract total after approval</span>
                  <span className="font-semibold text-gray-900">
                    {formatPenceAsGBP(variation.afterGrandTotalPence)}
                  </span>
                </div>
              </div>

              <label htmlFor="variation-accept-name" className="sr-only">
                Your name
              </label>
              <input
                id="variation-accept-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Type your full name"
                className="mt-3 block w-full rounded-lg border border-slate-500 bg-white px-3 py-2.5 text-sm text-gray-900 placeholder:text-slate-500 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                autoFocus
              />
              <p className="mt-2 text-xs text-gray-500">
                By typing your name and accepting, you agree to this variation and the updated contract
                total on behalf of your organisation.
              </p>
            </div>
          )}

          {mode === "decline" && (
            <div>
              <label htmlFor="variation-decline-name" className="sr-only">
                Your name (optional)
              </label>
              <input
                id="variation-decline-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name (optional)"
                className="block w-full rounded-lg border border-slate-500 bg-white px-3 py-2.5 text-sm text-gray-900 placeholder:text-slate-500 focus:border-slate-600 focus:ring-1 focus:ring-slate-600 focus:outline-none"
              />
              <label htmlFor="variation-decline-reason" className="sr-only">
                Reason
              </label>
              <textarea
                id="variation-decline-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for declining (optional)"
                rows={3}
                className="mt-2 block w-full rounded-lg border border-slate-500 bg-white px-3 py-2.5 text-sm text-gray-900 placeholder:text-slate-500 focus:border-slate-600 focus:ring-1 focus:ring-slate-600 focus:outline-none"
              />
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={mode === "accept" ? handleAccept : handleDecline}
              disabled={loading}
              className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
                mode === "accept"
                  ? "bg-emerald-700 hover:bg-emerald-800"
                  : "bg-red-600 hover:bg-red-700"
              }`}
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : mode === "accept" ? (
                <Check className="size-4" />
              ) : (
                <X className="size-4" />
              )}
              {loading
                ? "Processing..."
                : mode === "accept"
                  ? "Confirm approval"
                  : "Confirm decline"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("idle");
                setError(null);
              }}
              disabled={loading}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-500 bg-white px-4 py-2.5 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
