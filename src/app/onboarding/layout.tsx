import type { Metadata } from "next";
import { requireUser } from "@/server/session";
import { getBusinessByOwnerIdOrDefault } from "@/server/businesses";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Set up your business" };

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const session = await requireUser();
  const existing = await getBusinessByOwnerIdOrDefault(session.user.id);
  if (existing) redirect("/dashboard");
  return (
    <main className="flex min-h-screen supports-[min-height:100dvh]:min-h-dvh justify-center bg-slate-50 px-4 py-10 dark:bg-zinc-950">
      <div className="w-full max-w-lg animate-fade-in">{children}</div>
    </main>
  );
}