"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

function getErrorMessage(error: string | null): string | null {
  if (!error) return null;
  switch (error) {
    case "missing_token":
      return "No sign-in link was provided. Please request a new one.";
    case "invalid_token":
      return "This sign-in link is invalid or has already been used. Please request a new one.";
    case "verification_failed":
      return "Verification failed. Please try again.";
    case "rate_limited":
      return "Too many attempts. Please wait a few minutes and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

export function VerifyHandler() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  const urlError = searchParams.get("error");
  const [verifying, setVerifying] = useState(false);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const startedRef = useRef(false);

  // Derive error from URL params (set by GET redirect) or network failure
  const error = networkError ?? getErrorMessage(urlError) ?? (!token ? "No sign-in link was provided. Please request a new one." : null);

  useEffect(() => {
    if (error || !token || startedRef.current) return;
    startedRef.current = true;
    setVerifying(true);

    async function verify() {
      try {
        const res = await fetch("/api/portal/auth/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });

        if (res.ok) {
          router.replace("/portal");
        } else {
          const data = await res.json();
          setNetworkError(data.error || "Verification failed. Please request a new link.");
          setVerifying(false);
        }
      } catch {
        setNetworkError("Network error. Please check your connection and try again.");
        setVerifying(false);
      }
    }

    verify();
  }, [token, error, router]);

  if (error) {
    return (
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-gray-200">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
          <svg className="h-6 w-6 text-red-600 dark:text-red-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold text-gray-900">Link issue</h1>
        <p className="mt-2 text-sm text-gray-600">{error}</p>
        <a
          href="/portal/login"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-emerald-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
        >
          Request a new link
        </a>
      </div>
    );
  }

  if (verifying) {
    return (
      <div className="w-full max-w-md text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600" />
        <p className="mt-4 text-sm text-gray-600">Verifying your link and signing you in...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md text-center">
      <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600" />
      <p className="mt-4 text-sm text-gray-600">Verifying your link...</p>
    </div>
  );
}
