import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/display";

/**
 * Premium card frame shared by the auth screens (sign in, sign up, password
 * reset). Presentation only — all auth behaviour lives in the pages/forms.
 */
export function AuthCard({
  eyebrow,
  title,
  subtitle,
  children,
  footer,
  className,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "relative overflow-hidden rounded-2xl border-slate-200/70 bg-white shadow-xl shadow-slate-200/60 ring-1 ring-slate-900/5",
        "dark:border-zinc-700/70 dark:shadow-black/40 dark:ring-white/5",
        className,
      )}
    >
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary-600 via-indigo-500 to-primary-600"
      />
      <div className="p-6 sm:p-8">
        {eyebrow ? (
          <p className="text-xs font-semibold uppercase tracking-widest text-primary-600 dark:text-primary-400">{eyebrow}</p>
        ) : null}
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-zinc-100 sm:text-2xl">{title}</h1>
        {subtitle ? <p className="mt-1.5 text-sm text-slate-500 dark:text-zinc-400">{subtitle}</p> : null}
        <div className="mt-6">{children}</div>
        {footer ? <div className="mt-6 border-t border-slate-100 dark:border-zinc-800 pt-4">{footer}</div> : null}
      </div>
    </Card>
  );
}