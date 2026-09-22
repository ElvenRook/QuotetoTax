import { Suspense } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import VerifyEmailForm from "@/components/auth/VerifyEmailForm";
import { isEmailConfigured } from "@/lib/env";

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<AuthCard title="Verify your email">Loading…</AuthCard>}>
      <VerifyEmailForm emailConfigured={isEmailConfigured()} />
    </Suspense>
  );
}
