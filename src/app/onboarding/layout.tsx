import { requireUser } from "@/server/session";

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <main className="flex min-h-dvh justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-lg animate-fade-in">{children}</div>
    </main>
  );
}