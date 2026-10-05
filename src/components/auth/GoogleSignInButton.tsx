"use client";

import { useState, useTransition } from "react";
import { signIn } from "@/lib/auth-client";

const googleAuthEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";

/**
 * "Continue with Google" button — hidden unless the deployment sets
 * NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true (exact string; "false"/"1"/unset all
 * hide it). Server-side GOOGLE_CLIENT_ID/SECRET gate the actual provider
 * registration in src/server/auth.ts — without them the button shows but the
 * click returns a friendly error, so keep all three vars in sync.
 */
export function GoogleSignInButton({ next, className }: { next: string; className?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!googleAuthEnabled) return null;

  function handleClick() {
    setError(null);
    startTransition(async () => {
      // Round-trip through /api/auth/social-return: Google sessions would
      // otherwise get a persistent cookie (social sign-in has no rememberMe)
      // and survive browser restarts, unlike email sessions.
      const callbackURL = `/api/auth/social-return?next=${encodeURIComponent(next)}`;
      const res = await signIn.social({ provider: "google", callbackURL });
      if (res.error) {
        setError("Google sign-in isn't available right now. Try email and password instead.");
      }
    });
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        className="flex h-11 w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
      >
        <GoogleIcon aria-hidden />
        {isPending ? "Redirecting to Google…" : "Continue with Google"}
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-center text-xs text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function GoogleIcon(props: { "aria-hidden"?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" {...props}>
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.46a5.52 5.52 0 0 1-2.4 3.63v3h3.87c2.27-2.09 3.57-5.17 3.57-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28a7.23 7.23 0 0 1 0-4.56V6.63H1.29a12 12 0 0 0 0 10.74l3.98-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.6 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.63l3.98 3.09C6.22 6.87 8.87 4.76 12 4.76Z"
      />
    </svg>
  );
}