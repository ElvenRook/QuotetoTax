import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/AuthCard";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";
import { isEmailConfigured, isInstallerManaged } from "@/lib/env";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<AuthCard title="Reset password">Loading…</AuthCard>}>
      <ForgotPasswordForm
        emailConfigured={isEmailConfigured()}
        installerManaged={isInstallerManaged()}
      />
    </Suspense>
  );
}
