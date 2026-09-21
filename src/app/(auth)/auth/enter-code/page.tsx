"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthCard } from "@/components/auth/AuthCard";

function EnterCodeRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get("email") ?? "";

  useEffect(() => {
    router.replace(`/auth/verify-email${email ? `?email=${encodeURIComponent(email)}` : ""}`);
  }, [router, email]);

  return (
    <AuthCard title="Redirecting…">
      <p className="text-sm text-slate-600">
        This page has moved. Redirecting to verification…
      </p>
    </AuthCard>
  );
}

export default function EnterCodePage() {
  return (
    <Suspense fallback={<AuthCard title="Redirecting…">Loading…</AuthCard>}>
      <EnterCodeRedirect />
    </Suspense>
  );
}
