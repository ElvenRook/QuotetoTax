import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SecuritySettings } from "@/components/settings/SecuritySettings";

export const metadata: Metadata = { title: "Account security" };

export default function SecurityPage() {
  return (
    <div>
      <Link
        href="/settings"
        className="mb-4 inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Back to settings
      </Link>
      <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100">Account security</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
        Two-factor authentication is required on every account. Manage your authenticator app, passkeys and
        backup codes here.
      </p>
      <div className="mt-6 max-w-lg">
        <SecuritySettings />
      </div>
    </div>
  );
}
