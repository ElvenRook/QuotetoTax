import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SessionSettings } from "@/components/settings/SessionSettings";

export const metadata: Metadata = { title: "Active sessions" };

export default function SessionsPage() {
  return (
    <div>
      <Link
        href="/settings"
        className="mb-4 inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Back to settings
      </Link>
      <h1 className="text-xl font-semibold text-slate-900">Active sessions</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
        Manage your signed-in devices and sessions.
      </p>
      <div className="mt-6 max-w-2xl">
        <SessionSettings />
      </div>
    </div>
  );
}
