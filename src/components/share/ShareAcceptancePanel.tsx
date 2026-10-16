"use client";

import { useState, useCallback, useEffect } from "react";
import { Check, X, Loader2 } from "lucide-react";
import { SignaturePad } from "./SignaturePad";
import { MarkdownRenderer } from "@/components/ui/MarkdownRenderer";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";

interface ShareAcceptancePanelProps {
  /** Share-link token — used to build the default `/api/share/...` endpoints. */
  token?: string;
  /** Override the sign endpoint (portal passes its own session-authed route). */
  signEndpoint?: string;
  /** Override the decline endpoint (portal passes its own session-authed route). */
  declineEndpoint?: string;
  /** Called after a successful sign/decline — e.g. router.refresh() so the
   *  server-rendered status badge flips. */
  onSuccess?: () => void;
  documentType: "QUOTATION" | "INVOICE" | "CREDIT_NOTE" | "CERTIFICATE";
  status: string;
  customerAcceptedAt: string | null;
  customerDeclinedAt: string | null;
  customerDeclineReason: string | null;
  acceptedByName: string | null;
  termsAndConditions: string | null;
  showCancellationNotice: boolean;
  businessName: string;
  businessEmail: string | null;
  businessAddress: string | null;
}

export function ShareAcceptancePanel({
  token,
  signEndpoint,
  declineEndpoint,
  onSuccess,
  documentType,
  status,
  customerAcceptedAt,
  customerDeclinedAt,
  customerDeclineReason,
  acceptedByName,
  termsAndConditions,
  showCancellationNotice,
  businessName,
  businessEmail,
  businessAddress,
}: ShareAcceptancePanelProps) {
  if (documentType !== "QUOTATION") return null;

  if (customerAcceptedAt || status === "ACCEPTED") {
    return (
      <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-100">
            <Check className="size-4 text-emerald-700" />
          </div>
          <div>
            <p className="text-sm font-semibold text-emerald-800">This quotation has been accepted</p>
            {acceptedByName && (
              <p className="mt-0.5 text-xs text-emerald-700">
                Accepted by {acceptedByName} on{" "}
                {new Date(customerAcceptedAt ?? status).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (customerDeclinedAt || status === "REJECTED") {
    return (
      <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-red-100">
            <X className="size-4 text-red-600" />
          </div>
          <div>
            <p className="text-sm font-semibold text-red-800">This quotation has been declined</p>
            {customerDeclineReason && (
              <p className="mt-0.5 text-xs text-red-700">Reason: {customerDeclineReason}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <AcceptanceForm
      token={token}
      signEndpoint={signEndpoint}
      declineEndpoint={declineEndpoint}
      onSuccess={onSuccess}
      termsAndConditions={termsAndConditions}
      showCancellationNotice={showCancellationNotice}
      businessName={businessName}
      businessEmail={businessEmail}
      businessAddress={businessAddress}
    />
  );
}

function AcceptanceForm({
  token,
  signEndpoint,
  declineEndpoint,
  onSuccess,
  termsAndConditions,
  showCancellationNotice,
  businessName,
  businessEmail,
  businessAddress,
}: {
  token?: string;
  signEndpoint?: string;
  declineEndpoint?: string;
  onSuccess?: () => void;
  termsAndConditions: string | null;
  showCancellationNotice: boolean;
  businessName: string;
  businessEmail: string | null;
  businessAddress: string | null;
}) {
  const [mode, setMode] = useState<"idle" | "accept" | "decline">("idle");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.location.hash === "#sign") setMode("accept");
  }, []);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ type: "accepted" | "declined" } | null>(null);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [earlyStartConsent, setEarlyStartConsent] = useState(false);

  const handleSignature = useCallback((dataUrl: string) => {
    setSignatureDataUrl(dataUrl);
  }, []);

  const handleClearSignature = useCallback(() => {
    setSignatureDataUrl(null);
  }, []);

  async function handleAccept() {
    if (!name.trim()) {
      setError("Please enter your name to accept.");
      return;
    }
    if (!signatureDataUrl) {
      setError("Please draw your signature to accept.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(signEndpoint ?? `/api/share/${token}/sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          signatureDataUrl,
          earlyStartConsent,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to sign quotation.");
        return;
      }
      setSuccess({ type: "accepted" });
      onSuccess?.();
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
      const res = await fetch(declineEndpoint ?? `/api/share/${token}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          reason: reason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to decline quotation.");
        return;
      }
      setSuccess({ type: "declined" });
      onSuccess?.();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (success?.type === "accepted") {
    return (
      <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
        <Check className="mx-auto size-8 text-emerald-700" />
        <p className="mt-2 text-sm font-semibold text-emerald-800">Quotation signed and accepted</p>
        <p className="mt-1 text-xs text-emerald-700">
          Thank you, {name}. The signed PDF has been sent to the business.
        </p>
      </div>
    );
  }

  if (success?.type === "declined") {
    return (
      <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center">
        <X className="mx-auto size-8 text-amber-700" />
        <p className="mt-2 text-sm font-semibold text-amber-800">Quotation declined</p>
        <p className="mt-1 text-xs text-amber-700">The business has been notified.</p>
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
          Sign &amp; Accept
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
      {/* Terms & Conditions */}
      {termsAndConditions && (
        <CollapsibleSection title="Terms & Conditions">
          <MarkdownRenderer content={termsAndConditions} className="text-xs" />
        </CollapsibleSection>
      )}

      {/* Cancellation Notice */}
      {showCancellationNotice && (
        <CollapsibleSection title="Your right to cancel" defaultOpen>
          <div className="space-y-3">
            <p className="font-medium text-gray-800">Cancellation notice (Consumer Contracts Regulations 2013)</p>
            <p>
              You have the right to cancel this contract within 14 days without giving any reason. The cancellation
              period will expire after 14 days from the day on which you enter into this contract.
            </p>
            <p>
              To exercise the right to cancel, you must inform us of your decision to cancel this contract by a clear
              statement (e.g. a letter sent by post or email). You may use the model cancellation form below, but it is
              not obligatory.
            </p>
            <p>
              To meet the cancellation deadline, it is sufficient for you to send your communication concerning your
              exercise of the right to cancel before the cancellation period has expired.
            </p>

            <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
              <p className="mb-2 font-semibold text-gray-800">MODEL CANCELLATION FORM</p>
              <p className="mb-2 italic text-gray-600">(Complete and return this form only if you wish to withdraw from the contract)</p>
              <p className="mb-1">To: {businessName}</p>
              {businessAddress && <p className="mb-1">{businessAddress}</p>}
              {businessEmail && <p className="mb-3">{businessEmail}</p>}
              <p className="mb-1">I/We (*) hereby give notice that I/We (*) cancel my/our (*) contract for the supply of the following service:</p>
              <p className="mb-1">_________________________________________________________</p>
              <p className="mb-1">Ordered on / received on (*): ___________________________</p>
              <p className="mb-1">Name of consumer(s): ____________________________________</p>
              <p className="mb-1">Address of consumer(s): _________________________________</p>
              <p className="mb-3 ml-6">_______________________________</p>
              <p className="mb-1">Signature of consumer(s) (only if this form is notified on paper):</p>
              <p className="mb-1">_________________________________________________________</p>
              <p className="mb-1">Date: ___________________________________________________</p>
              <p className="mt-2 text-[10px] text-gray-500">(*) Delete as appropriate.</p>
            </div>
          </div>
        </CollapsibleSection>
      )}

      {/* Acceptance form */}
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
        <p className="mb-3 text-sm font-medium text-gray-900">
          {mode === "accept"
            ? "Draw your signature below, then type your name"
            : "Optionally provide a reason for declining"}
        </p>

        {error && (
          <div className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>
        )}

        <div className="space-y-3">
          {mode === "accept" && (
            <>
              <SignaturePad onSignature={handleSignature} onClear={handleClearSignature} disabled={loading} />
              <div>
                <label htmlFor="accept-name" className="sr-only">
                  Your name
                </label>
                <input
                  id="accept-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Type your full name"
                  className="block w-full rounded-lg border border-slate-500 bg-white px-3 py-2.5 text-sm text-gray-900 placeholder:text-slate-500 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  autoFocus
                />

                {/* Express request to start work early */}
                {showCancellationNotice && (
                  <label className="mt-3 flex items-start gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={earlyStartConsent}
                      onChange={(e) => setEarlyStartConsent(e.target.checked)}
                      className="mt-0.5 size-4 shrink-0 rounded border-slate-500 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span className="leading-snug">
                      I request that {businessName} begins work before the 14-day cancellation period ends. I understand
                      that if I cancel after work has started, I will be charged proportionally for work already completed.
                    </span>
                  </label>
                )}

                <p className="mt-2 text-xs text-gray-500">
                  By drawing your signature and typing your name, you accept this quotation and its terms.
                </p>
              </div>
            </>
          )}

          {mode === "decline" && (
            <div>
              <label htmlFor="decline-name" className="sr-only">
                Your name (optional)
              </label>
              <input
                id="decline-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name (optional)"
                className="block w-full rounded-lg border border-slate-500 bg-white px-3 py-2.5 text-sm text-gray-900 placeholder:text-slate-500 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
              />
              <label htmlFor="decline-reason" className="sr-only">
                Reason
              </label>
              <textarea
                id="decline-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for declining (optional)"
                rows={3}
                className="mt-2 block w-full rounded-lg border border-slate-500 bg-white px-3 py-2.5 text-sm text-gray-900 placeholder:text-slate-500 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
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
                  ? "Sign & Confirm"
                  : "Confirm Decline"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("idle");
                setError(null);
                setSignatureDataUrl(null);
                setEarlyStartConsent(false);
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
