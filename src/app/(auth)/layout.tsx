import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ReceiptText, ShieldCheck, Sparkles } from "lucide-react";
import { AppBrandMark } from "@/components/branding/AppBrandMark";
import { COPYRIGHT_NOTICE } from "@/lib/copyright";

const FEATURES = [
  { icon: Sparkles, text: "AI-assisted quotation drafting" },
  { icon: CalendarDays, text: "Job board & calendar" },
  { icon: ReceiptText, text: "Payment reminders & chasers" },
  { icon: ShieldCheck, text: "Two-factor authentication" },
] as const;

const BUBBLE =
  "rounded-3xl bg-sky-100/80 p-6 text-slate-900 shadow-xl ring-1 ring-white/60 backdrop-blur-md dark:bg-sky-950/75 dark:text-zinc-100 dark:ring-white/10";

function LogoMark({ className }: { className?: string }) {
  return (
    <div
      className={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary-600 to-indigo-700 text-white shadow-lg shadow-primary-900/20 ring-1 ring-white/20 ${className ?? ""}`}
    >
      <AppBrandMark className="size-[22px]" />
    </div>
  );
}

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative min-h-screen supports-[min-height:100dvh]:min-h-dvh overflow-hidden">
      {/* Fallback gradient — shows if the background image is missing */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-sky-100 via-sky-200 to-blue-300"
      />
      {/* Blue-wave background image */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[url('/login_screen.webp')] bg-cover bg-center"
      />
      {/* Readability wash — lightens in light mode, darkens in dark mode */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-white/15 dark:bg-black/45"
      />

      <div className="relative flex min-h-screen supports-[min-height:100dvh]:min-h-dvh flex-col lg:flex-row lg:items-center">
        {/* Brand panel — desktop only */}
        <aside className="relative hidden p-10 lg:flex lg:w-[52%] xl:p-14">
          <div className={`w-full ${BUBBLE} p-8 xl:p-10`}>
            <div className="flex items-center gap-3">
              <LogoMark />
              <span className="text-lg font-semibold tracking-tight">QuotetoTax</span>
            </div>

            <p className="mt-6 text-base font-semibold tracking-tight">
              Welcome to QuotetoTax
            </p>

            <h2 className="mt-2 text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
              Quotations, invoices and reminders — all in one place.
            </h2>

            <ul className="mt-8 space-y-4">
              {FEATURES.map((f) => (
                <li key={f.text} className="flex items-center gap-3 text-sm">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/70 text-primary-700 ring-1 ring-white/60 dark:bg-white/10 dark:text-primary-400 dark:ring-white/15">
                    <f.icon className="size-4.5" aria-hidden />
                  </span>
                  {f.text}
                </li>
              ))}
            </ul>

            <p className="mt-10 text-xs text-slate-700 dark:text-zinc-300">
              Protected by two-factor authentication · Your data stays yours
            </p>
          </div>
        </aside>

        {/* Form panel */}
        <section className="relative flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:py-14">
          <div className="w-full max-w-md animate-fade-in motion-reduce:animate-none">
            <div className={BUBBLE}>
              <div className="mb-6 flex flex-col items-center gap-2.5 lg:hidden">
                <div className="flex items-center gap-2.5">
                  <LogoMark />
                  <span className="text-lg font-semibold tracking-tight">QuotetoTax</span>
                </div>
                <p className="text-base font-semibold tracking-tight">
                  Welcome to QuotetoTax
                </p>
              </div>
              {children}
              <p className="mt-8 text-center text-xs text-slate-700 dark:text-zinc-300">
                <Link href="/terms" className="hover:text-slate-900 dark:hover:text-zinc-100">Terms &amp; Conditions</Link>
                {" · "}
                <Link href="/privacy" className="hover:text-slate-900 dark:hover:text-zinc-100">Privacy Policy</Link>
                {" · "}
                <Link href="/cookies" className="hover:text-slate-900 dark:hover:text-zinc-100">Cookies</Link>
                {" · "}
                <Link href="/accessibility" className="hover:text-slate-900 dark:hover:text-zinc-100">Accessibility</Link>
              </p>
              <p className="mt-2 text-center text-xs text-slate-600 dark:text-zinc-400">
                {COPYRIGHT_NOTICE}
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
