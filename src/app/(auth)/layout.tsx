import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ReceiptText, ShieldCheck, Sparkles } from "lucide-react";

const FEATURES = [
  { icon: Sparkles, text: "AI-assisted quotation drafting" },
  { icon: CalendarDays, text: "Job board & calendar" },
  { icon: ReceiptText, text: "Payment reminders & chasers" },
  { icon: ShieldCheck, text: "Two-factor authentication" },
] as const;

function LogoMark({ className }: { className?: string }) {
  return (
    <div
      className={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary-600 to-indigo-700 text-white shadow-lg shadow-primary-900/20 ring-1 ring-white/20 ${className ?? ""}`}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <path d="M9 14l2 2 4-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function DotGrid({ className, color }: { className?: string; color: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 ${className ?? ""}`}
      style={{
        backgroundImage: `radial-gradient(${color} 1px, transparent 1px)`,
        backgroundSize: "24px 24px",
      }}
    />
  );
}

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative min-h-screen supports-[min-height:100dvh]:min-h-dvh overflow-hidden bg-gradient-to-br from-slate-50 via-white to-indigo-50/70 dark:from-zinc-950 dark:via-zinc-900 dark:to-indigo-950/30">
      {/* Decorative backdrop for the light (form) side */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-40 -top-40 size-[30rem] rounded-full bg-primary-200/40 blur-3xl dark:bg-primary-800/20"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-48 -left-32 size-[32rem] rounded-full bg-indigo-200/40 blur-3xl dark:bg-indigo-800/20"
      />
      <DotGrid color="#cbd5e1" className="opacity-40" />

      <div className="relative flex min-h-screen supports-[min-height:100dvh]:min-h-dvh flex-col lg:flex-row">
        {/* Brand panel — desktop only */}
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-primary-800 via-primary-700 to-indigo-800 p-10 text-white lg:flex lg:w-[55%] xl:p-14">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-white/10 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-32 -left-20 size-[26rem] rounded-full bg-indigo-300/20 blur-3xl"
          />
          <DotGrid color="rgba(255,255,255,0.07)" />

          <div className="relative flex items-center gap-3">
            <LogoMark />
            <span className="text-lg font-semibold tracking-tight text-white">Quotation Master</span>
          </div>

          <div className="relative max-w-md">
            <h1 className="text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
              Quotations, invoices and reminders — all in one place.
            </h1>
            <ul className="mt-8 space-y-4">
              {FEATURES.map((f) => (
                <li key={f.text} className="flex items-center gap-3 text-sm text-white/85">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                    <f.icon className="size-4.5" aria-hidden />
                  </span>
                  {f.text}
                </li>
              ))}
            </ul>
          </div>

          <p className="relative text-xs text-white/60">
            Protected by two-factor authentication · Your data stays yours
          </p>
        </aside>

        {/* Form panel */}
        <section className="relative flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:py-14">
          <div className="w-full max-w-md animate-fade-in motion-reduce:animate-none">
            <div className="mb-6 flex items-center justify-center gap-2.5 lg:hidden">
              <LogoMark />
              <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">Quotation Master</span>
            </div>
            {children}
            <p className="mt-8 text-center text-xs text-slate-400 dark:text-zinc-500">
              <Link href="/terms" className="hover:text-slate-600 dark:hover:text-zinc-300">Terms of Service</Link>
              {" · "}
              <Link href="/privacy" className="hover:text-slate-600 dark:hover:text-zinc-300">Privacy Policy</Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}