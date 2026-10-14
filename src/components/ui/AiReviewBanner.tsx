"use client";

import { useState } from "react";
import { ShieldAlert, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { parseAiWarnings } from "@/lib/ai-review";

interface AiReviewBannerProps {
  warningsJson: string | null;
  onReview: () => Promise<void>;
}

/**
 * Amber banner shown while AI-drafted content is awaiting the owner's review.
 * Sending is blocked server-side until `onReview` succeeds (review-ai endpoint).
 */
export function AiReviewBanner({ warningsJson, onReview }: AiReviewBannerProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const warnings = parseAiWarnings(warningsJson);

  if (!warningsJson || warnings.length === 0) return null;

  return (
    <div role="alert" data-testid="ai-review-banner" className="rounded-lg border border-amber-300 bg-amber-50/70 p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-800">
        <ShieldAlert className="size-4 shrink-0" aria-hidden /> AI-drafted content needs your review
      </p>
      <ul className="mt-1.5 space-y-1">
        {warnings.map((w, i) => (
          <li key={i} className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <span aria-hidden>•</span>
            <span>{w}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">
        Nothing is sent to a client until you confirm you have checked the AI-drafted content.
      </p>
      {error ? <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p> : null}
      <Button
        size="md"
        variant="secondary"
        loading={busy}
        loadingLabel="Recording review…"
        onClick={() => {
          setError(null);
          setBusy(true);
          onReview()
            .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not record the review"))
            .finally(() => setBusy(false));
        }}
        icon={<CheckCheck className="size-4" aria-hidden />}
        className="mt-3"
      >
        I&apos;ve reviewed and verified this content
      </Button>
    </div>
  );
}