import { Suspense } from "react";
import { Card } from "@/components/ui/display";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";
import { isEmailConfigured } from "@/lib/env";

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<Card className="p-6 sm:p-8">Loading…</Card>}>
      <ForgotPasswordForm emailConfigured={isEmailConfigured()} />
    </Suspense>
  );
}