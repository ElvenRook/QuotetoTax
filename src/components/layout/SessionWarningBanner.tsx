"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { revokeOtherSessions } from "@/lib/auth-client";

const DISMISS_KEY = "qm_ua_warning_dismissed";

export function SessionWarningBanner() {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(DISMISS_KEY) === "true";
  });
  const [working, setWorking] = useState(false);

  if (dismissed) return null;

  function handleDismiss() {
    localStorage.setItem(DISMISS_KEY, "true");
    setDismissed(true);
  }

  async function handleSecure() {
    setWorking(true);
    await revokeOtherSessions();
    router.push("/settings/security");
  }

  return (
    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4" role="alert">
      <div className="flex items-start gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
          <AlertTriangle className="size-4" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-amber-800">
            Different browser detected
          </p>
          <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
            We noticed you&apos;re using a different browser or device than when you
            last signed in. Is this you?
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleDismiss}
            >
              Yes, it&apos;s me
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              loading={working}
              loadingLabel="Securing…"
              onClick={handleSecure}
            >
              No, secure my account
            </Button>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="shrink-0 rounded p-1 text-amber-500 hover:text-amber-700"
          aria-label="Dismiss"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
